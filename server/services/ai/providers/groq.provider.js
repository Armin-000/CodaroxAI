import { env } from "../../../config/env.js";
import { buildOpenRouterPayload } from "../messageAdapter.js";
import { readProviderError } from "../../../utils/http.js";
import {
  fetchProvider,
  isTransientProviderStatus,
  parseRetryAfterMs,
} from "../providerResilience.js";

function compatibleMessages(messages) {
  return messages.map((message) => {
    if (!Array.isArray(message?.content)) return message;
    const content = message.content.filter((part) => part?.type !== "file");
    return { ...message, content: content.length ? content : "(empty message)" };
  });
}

function extractDeltaContent(parsed) {
  const value = parsed?.choices?.[0]?.delta?.content;
  if (typeof value === "string") return value;
  if (!Array.isArray(value)) return "";
  return value.map((part) => typeof part === "string" ? part : part?.text || "").join("");
}

function ensureReady(state, handlers, modelConfig) {
  if (state.ready) return;
  state.ready = true;
  handlers.onReady({
    provider: "Groq",
    model: state.actualModel || modelConfig.upstreamModel,
    contextLimit: modelConfig.contextLimit,
  });
}

function parseSseLine(line, state, handlers, modelConfig) {
  const trimmed = String(line || "").trim();
  if (!trimmed.startsWith("data:")) return;
  const payload = trimmed.slice(5).trim();
  if (!payload || payload === "[DONE]") return;

  try {
    const parsed = JSON.parse(payload);
    if (parsed?.model) state.actualModel = parsed.model;
    if (parsed?.error) {
      state.providerError = {
        status: Number(parsed.error?.code || parsed.error?.status || 502) || 502,
        message: parsed.error?.message || "Groq returned a streaming error.",
      };
      return;
    }

    const choice = parsed?.choices?.[0];
    if (choice?.finish_reason) state.finishReason = choice.finish_reason;
    const delta = extractDeltaContent(parsed);
    if (delta) {
      ensureReady(state, handlers, modelConfig);
      state.generatedText += delta;
      state.emitted = true;
      handlers.onDelta(delta);
    }
    if (parsed?.usage) {
      state.usage = {
        promptTokens: Number(parsed.usage.prompt_tokens || 0),
        completionTokens: Number(parsed.usage.completion_tokens || 0),
        totalTokens: Number(parsed.usage.total_tokens || 0),
      };
    }
  } catch {
    // Ignore provider metadata that is not JSON.
  }
}

export async function streamGroq({ body, modelConfig, signal, handlers }) {
  if (!env.groqApiKey) {
    return { ok: false, status: 503, error: "GROQ_API_KEY is not configured.", unavailable: true };
  }

  const payload = await buildOpenRouterPayload(body, modelConfig);
  let upstream;
  let attempts = 1;

  try {
    const result = await fetchProvider(
      "https://api.groq.com/openai/v1/chat/completions",
      {
        method: "POST",
        signal,
        headers: {
          Authorization: `Bearer ${env.groqApiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: modelConfig.upstreamModel,
          stream: true,
          stream_options: { include_usage: true },
          temperature: payload.settings.temperature,
          max_completion_tokens: Math.min(payload.settings.maxTokens, modelConfig.maxOutputTokens || 16384),
          messages: compatibleMessages(payload.messages),
        }),
      },
      { maxAttempts: 2 }
    );
    upstream = result.response;
    attempts = result.attempts;
  } catch (error) {
    if (error?.name === "AbortError") throw error;
    return { ok: false, status: 502, error: "Unable to reach Groq.", unavailable: true, attempts };
  }

  if (!upstream.ok || !upstream.body) {
    return {
      ok: false,
      status: upstream.status || 502,
      error: await readProviderError(upstream),
      unavailable: isTransientProviderStatus(upstream.status),
      retryAfterMs: parseRetryAfterMs(upstream),
      attempts,
    };
  }

  const reader = upstream.body.getReader();
  const decoder = new TextDecoder();
  const state = {
    generatedText: "",
    emitted: false,
    ready: false,
    finishReason: null,
    usage: null,
    actualModel: modelConfig.upstreamModel,
    providerError: null,
  };
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() || "";
    for (const line of lines) parseSseLine(line, state, handlers, modelConfig);
  }

  buffer += decoder.decode();
  if (buffer.trim()) {
    for (const line of buffer.split(/\r?\n/)) parseSseLine(line, state, handlers, modelConfig);
  }

  if (state.providerError && !state.emitted) {
    return {
      ok: false,
      status: state.providerError.status,
      error: state.providerError.message,
      unavailable: true,
      attempts,
    };
  }

  if (!state.ready) ensureReady(state, handlers, modelConfig);
  if (state.usage) {
    handlers.onUsage({
      usage: state.usage,
      model: state.actualModel,
      contextLimit: modelConfig.contextLimit,
      provider: "Groq",
    });
  }
  if (state.providerError && state.emitted) handlers.onProviderError(state.providerError.message);

  return {
    ok: true,
    provider: "Groq",
    model: state.actualModel,
    contextLimit: modelConfig.contextLimit,
    generatedText: state.generatedText,
    finishReason: state.finishReason,
    emitted: state.emitted,
    usage: state.usage,
    interrupted: Boolean(state.providerError),
    attempts,
  };
}
