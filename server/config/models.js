import { env } from "./env.js";

export const MODEL_CONFIG = Object.freeze({
  auto: {
    id: "auto",
    provider: "auto",
    contextLimit: 1_048_576,
  },
  "gemini-3.8-flash": {
    id: "gemini-3.8-flash",
    provider: "google",
    upstreamModel: "gemini-3.8-flash",
    contextLimit: 1_048_576,
    multimodal: true,
  },
  "gemini-3.5-flash-lite": {
    id: "gemini-3.5-flash-lite",
    provider: "google",
    upstreamModel: "gemini-3.5-flash-lite",
    contextLimit: 1_048_576,
    multimodal: true,
  },
  "groq-qwen-3.8-27b": {
    id: "groq-qwen-3.8-27b",
    provider: "groq",
    upstreamModel: env.groqPrimaryModel,
    contextLimit: 131_072,
    maxOutputTokens: 16_384,
    multimodal: true,
  },
  "groq-gpt-oss-20b": {
    id: "groq-gpt-oss-20b",
    provider: "groq",
    upstreamModel: env.groqSecondaryModel,
    contextLimit: 131_072,
    maxOutputTokens: 32_768,
    textOnly: true,
  },
  "cloudflare-gpt-oss-20b": {
    id: "cloudflare-gpt-oss-20b",
    provider: "cloudflare",
    upstreamModel: env.cloudflareTextModel,
    contextLimit: 128_000,
    maxOutputTokens: 8_192,
    textOnly: true,
  },
  "ling-3.0-flash-vl": {
    id: "ling-3.0-flash-vl",
    provider: "openrouter",
    upstreamModel: "inclusionai/ling-3.0-flash-vl:free",
    contextLimit: 262_144,
    multimodal: true,
  },
  "openrouter-free": {
    id: "openrouter-free",
    provider: "openrouter",
    upstreamModel: "openrouter/free",
    contextLimit: 131_072,
    multimodal: true,
    internal: true,
  },
  "nemotron-3-ultra": {
    id: "nemotron-3-ultra",
    provider: "openrouter",
    upstreamModel: "nvidia/nemotron-3-ultra-550b-a55b:free",
    contextLimit: 1_000_000,
    textOnly: true,
  },
});

export function getModelConfig(choice = "auto") {
  return MODEL_CONFIG[choice] || MODEL_CONFIG.auto;
}
