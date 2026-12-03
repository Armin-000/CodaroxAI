import { getModelConfig, MODEL_CONFIG } from "../../config/models.js";
import { env } from "../../config/env.js";
import {
  extractLastUserText,
  normalizeCroatianResponse,
  shouldNormalizeCroatian,
} from "../language/croatianNormalizer.js";
import { streamGemini } from "./providers/gemini.provider.js";
import { streamOpenRouter } from "./providers/openrouter.provider.js";
import { streamGroq } from "./providers/groq.provider.js";
import { streamCloudflareText } from "./providers/cloudflare-text.provider.js";
import {
  getCircuitState,
  providerCircuitKey,
  recordProviderFailure,
  recordProviderSuccess,
  shouldAutoFallback,
} from "./providerResilience.js";

const AUTO_ROUTE = Object.freeze([
  { provider: "google", modelId: "gemini-3.8-flash" },
  { provider: "google", modelId: "gemini-3.5-flash-lite" },
  { provider: "groq", modelId: "groq-gpt-oss-20b" },
  { provider: "groq", modelId: "groq-qwen-3.8-27b" },
  { provider: "openrouter", modelId: "ling-3.0-flash-vl" },
  { provider: "openrouter", modelId: "openrouter-free" },
  { provider: "cloudflare", modelId: "cloudflare-gpt-oss-20b" },
]);

function selectedChoice(body) {
  const requested = String(body?.model || body?.settings?.model || "auto").trim();
  return Object.hasOwn(MODEL_CONFIG, requested) ? requested : "auto";
}

function croatianPolicy(body) {
  const messages = Array.isArray(body?.messages) ? body.messages : [];
  const normalize = shouldNormalizeCroatian(body, extractLastUserText(messages));
  const stripGreeting = messages.filter((message) => message?.role === "user").length > 1;
  return { normalize, stripGreeting };
}

function providerConfigured(provider) {
  if (provider === "google") return Boolean(env.geminiApiKey);
  if (provider === "groq") return Boolean(env.groqApiKey);
  if (provider === "cloudflare") return Boolean(env.cloudflareAccountId && env.cloudflareApiToken);
  if (provider === "openrouter") return Boolean(env.openRouterApiKey);
  return false;
}

function providerLabel(provider) {
  if (provider === "google") return "Google";
  if (provider === "groq") return "Groq";
  if (provider === "cloudflare") return "Cloudflare Workers AI";
  return "OpenRouter";
}

function shortError(value) {
  return String(value || "Unknown provider error").replace(/\s+/g, " ").slice(0, 240);
}

function requestHasVisualInput(body) {
  const messages = Array.isArray(body?.messages) ? body.messages : [];
  const documents = Array.isArray(body?.documents) ? body.documents : [];

  for (const message of messages) {
    if (Array.isArray(message?.attachments)) {
      if (message.attachments.some((item) => String(item?.mimeType || item?.type || "").startsWith("image/"))) {
        return true;
      }
    }
    if (Array.isArray(message?.content)) {
      if (message.content.some((part) => part?.type === "image_url")) return true;
    }
  }

  return documents.some((item) => String(item?.mimeType || item?.type || "").startsWith("image/"));
}

async function runProvider({ provider, body, modelConfig, signal, origin, handlers }) {
  if (provider === "google") {
    return streamGemini({ body, modelConfig, signal, handlers });
  }
  if (provider === "groq") {
    return streamGroq({ body, modelConfig, signal, handlers });
  }
  if (provider === "cloudflare") {
    return streamCloudflareText({ body, modelConfig, signal, handlers });
  }
  return streamOpenRouter({ body, modelConfig, signal, origin, handlers });
}

function retryAfterFromFailures(failures) {
  const values = failures
    .map((failure) => Number(failure.retryAfterMs || 0))
    .filter((value) => Number.isFinite(value) && value > 0);
  return values.length ? Math.min(...values) : 0;
}

function aggregateAutoFailure(failures) {
  const attempted = failures.filter((failure) => !failure.skipped);
  const allRateLimited = attempted.length > 0 && attempted.every((failure) => failure.status === 429);
  const retryAfterMs = retryAfterFromFailures(failures);

  return {
    ok: false,
    status: allRateLimited ? 429 : 503,
    error: allRateLimited
      ? "All available AI routes are temporarily rate-limited. Please try again shortly."
      : "All available AI routes are temporarily unavailable. Please try again shortly.",
    unavailable: true,
    retryAfterMs,
    routeFailures: failures.map(({ provider, model, status, skipped }) => ({
      provider,
      model,
      status,
      skipped: Boolean(skipped),
    })),
  };
}

async function routeAuto({ body, signal, origin, handlers, requestId, providerTimeoutMs = 0 }) {
  const needsVision = requestHasVisualInput(body);
  const candidates = AUTO_ROUTE.filter((candidate) => {
    if (!providerConfigured(candidate.provider)) return false;
    const modelConfig = MODEL_CONFIG[candidate.modelId];
    if (needsVision && modelConfig?.textOnly) return false;
    return true;
  });

  if (!candidates.length) {
    return {
      ok: false,
      status: 503,
      error: "No compatible AI provider is configured. Add GEMINI_API_KEY, GROQ_API_KEY, Cloudflare credentials or OPENROUTER_API_KEY.",
      unavailable: true,
    };
  }

  const failures = [];

  for (let index = 0; index < candidates.length; index += 1) {
    const candidate = candidates[index];
    const modelConfig = MODEL_CONFIG[candidate.modelId];
    const key = providerCircuitKey(candidate.provider, modelConfig.upstreamModel);
    const circuit = getCircuitState(key);

    if (circuit.open) {
      failures.push({
        provider: providerLabel(candidate.provider),
        model: modelConfig.upstreamModel,
        status: 503,
        retryAfterMs: circuit.retryAfterMs,
        skipped: true,
      });
      console.warn(
        `[Codarox AI][${requestId}] skip ${providerLabel(candidate.provider)}/${modelConfig.upstreamModel} ` +
        `(circuit open ${Math.ceil(circuit.retryAfterMs / 1000)}s)`
      );
      continue;
    }

    console.info(
      `[Codarox AI][${requestId}] route ${index + 1}/${candidates.length} -> ` +
      `${providerLabel(candidate.provider)}/${modelConfig.upstreamModel}`
    );

    handlers.onRouting?.({ provider: providerLabel(candidate.provider), model: modelConfig.upstreamModel });
    // Per-provider deadline is enabled only for long-running presentation jobs.
    // Regular chat requests keep their existing routing semantics.
    const attemptController = providerTimeoutMs > 0 ? new AbortController() : null;
    const onParentAbort = () => attemptController?.abort();
    if (attemptController) {
      if (signal?.aborted) attemptController.abort();
      else signal?.addEventListener("abort", onParentAbort, { once: true });
    }
    const timeoutId = attemptController ? setTimeout(() => attemptController.abort(), providerTimeoutMs) : null;
    let result;
    try {
      result = await runProvider({
        provider: candidate.provider,
        body,
        modelConfig,
        signal: attemptController?.signal || signal,
        origin,
        handlers,
      });
    } catch (error) {
      if (signal?.aborted) throw error;
      if (!attemptController?.signal.aborted) throw error;
      result = { ok: false, status: 504, error: "AI provider exceeded its response deadline.", unavailable: true };
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
      signal?.removeEventListener("abort", onParentAbort);
    }
    if (providerTimeoutMs > 0 && result.ok && (result.interrupted || !result.generatedText?.trim())) {
      result = { ok: false, status: 502, error: "AI provider returned an incomplete outline.", unavailable: true };
    }

    if (result.ok) {
      recordProviderSuccess(key);
      console.info(
        `[Codarox AI][${requestId}] selected ${result.provider}/${result.model} ` +
        `(provider attempts: ${result.attempts || 1})`
      );
      return result;
    }

    const circuitAfterFailure = recordProviderFailure(key, result);
    failures.push({
      provider: providerLabel(candidate.provider),
      model: modelConfig.upstreamModel,
      status: Number(result.status || 502),
      retryAfterMs: Math.max(Number(result.retryAfterMs || 0), Number(circuitAfterFailure.retryAfterMs || 0)),
      skipped: false,
    });

    console.warn(
      `[Codarox AI][${requestId}] ${providerLabel(candidate.provider)}/${modelConfig.upstreamModel} ` +
      `failed HTTP ${result.status || 502}: ${shortError(result.error)}`
    );

    if (!shouldAutoFallback(result)) return result;
  }

  return aggregateAutoFailure(failures);
}

export async function routeChat({ body, signal, origin, handlers, requestId = "no-request-id", providerTimeoutMs = 0 }) {
  const choice = selectedChoice(body);
  const requested = getModelConfig(choice);
  const language = croatianPolicy(body);

  let result;

  if (choice === "auto") {
    result = await routeAuto({ body, signal, origin, handlers, requestId, providerTimeoutMs });
    return result.ok ? finalize(result, language, handlers) : result;
  }

  if (!providerConfigured(requested.provider)) {
    return {
      ok: false,
      status: 503,
      error: `${providerLabel(requested.provider)} is not configured on this server.`,
      unavailable: true,
    };
  }

  if (requested.textOnly && requestHasVisualInput(body)) {
    return {
      ok: false,
      status: 400,
      error: "The selected model is text-only. Choose Auto or a vision-capable model for image input.",
    };
  }

  result = await runProvider({
    provider: requested.provider,
    body,
    modelConfig: requested,
    signal,
    origin,
    handlers,
  });

  return result.ok ? finalize(result, language, handlers) : result;
}

function finalize(result, language, handlers) {
  if (language.normalize && result.generatedText?.trim()) {
    const normalized = normalizeCroatianResponse(result.generatedText, {
      stripGreeting: language.stripGreeting,
      stripGenericEnding: true,
    });
    if (normalized && normalized !== result.generatedText) {
      handlers.onReplace(normalized);
      result.generatedText = normalized;
    }
  }
  return result;
}
