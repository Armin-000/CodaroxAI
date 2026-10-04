import { env } from "../../../config/env.js";
import { buildOpenRouterPayload } from "../messageAdapter.js";
import { readProviderError } from "../../../utils/http.js";
import {
  fetchProvider,
  isTransientProviderStatus,
  parseRetryAfterMs,
} from "../providerResilience.js";

function textOnlyMessages(messages) {
  return messages.map((message) => {
    if (!Array.isArray(message?.content)) return message;
    const text = message.content
      .filter((part) => part?.type === "text")
      .map((part) => part.text || "")
      .join("\n")
      .trim();
    return { ...message, content: text || "(empty message)" };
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
        message: parsed.error?.message || "Cloudflare Workers AI returned a streaming error.",
      };
      return;
    }

    const choice = parsed?.choices?.[0];
    if (choice?.finish_reason) state.finishReason = choice.finish_reason;
    const delta = choice?.delta?.content;
    if (typeof delta === "string" && delta) {
      if (!state.ready) {
        state.ready = true;
        handlers.onReady({
          provider: "Cloudflare Workers AI",
          model: state.actualModel || modelConfig.upstreamModel,
          contextLimit: modelConfig.contextLimit,
        });
      }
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
    // Ignore non-JSON provider metadata.
  }
}

export async function streamCloudflareText({ body, modelConfig, signal, handlers }) {
  if (!env.cloudflareAccountId || !env.cloudflareApiToken) {
    return {
      ok: false,
      status: 503,
      error: "Cloudflare Workers AI credentials are not configured.",
      unavailable: true,
    };
  }

  const payload = await buildOpenRouterPayload(body, modelConfig);
  const endpoint =
    `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(env.cloudflareAccountId)}/ai/v1/chat/completions`;

  let upstream;
  let attempts = 1;
  try {
    const result = await fetchProvider(
      endpoint,
      {
        method: "POST",
        signal,
        headers: {
          Authorization: `Bearer ${env.cloudflareApiToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: modelConfig.upstreamModel,
          stream: true,
          temperature: payload.settings.temperature,
          max_tokens: Math.min(payload.settings.maxTokens, modelConfig.maxOutputTokens || 8192),
          messages: textOnlyMessages(payload.messages),
          options: { rejectIfBusy: true },
        }),
      },
      { maxAttempts: 2 }
    );
    upstream = result.response;
    attempts = result.attempts;
  } catch (error) {
    if (error?.name === "AbortError") throw error;
    return {
      ok: false,
      status: 502,
      error: "Unable to reach Cloudflare Workers AI text generation.",
      unavailable: true,
      attempts,
    };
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

  if (!state.ready) {
    state.ready = true;
    handlers.onReady({
      provider: "Cloudflare Workers AI",
      model: state.actualModel,
      contextLimit: modelConfig.contextLimit,
    });
  }

  if (state.usage) {
    handlers.onUsage({
      usage: state.usage,
      model: state.actualModel,
      contextLimit: modelConfig.contextLimit,
      provider: "Cloudflare Workers AI",
    });
  }
  if (state.providerError && state.emitted) handlers.onProviderError(state.providerError.message);

  return {
    ok: true,
    provider: "Cloudflare Workers AI",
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
