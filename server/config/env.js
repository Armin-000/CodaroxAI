import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const env = Object.freeze({
  port: Number(process.env.PORT || 8787),
  appName: process.env.APP_NAME || "Codarox AI",
  openRouterApiKey: process.env.OPENROUTER_API_KEY || "",
  openRouterModel: (process.env.OPENROUTER_MODEL || "inclusionai/ling-3.0-flash-vl:free").trim(),
  geminiApiKey: process.env.GEMINI_API_KEY || "",
  groqApiKey: process.env.GROQ_API_KEY || "",
  groqPrimaryModel: (process.env.GROQ_PRIMARY_MODEL || "qwen/qwen3.8-27b").trim(),
  groqSecondaryModel: (process.env.GROQ_SECONDARY_MODEL || "openai/gpt-oss-20b").trim(),
  cloudflareAccountId: (process.env.CLOUDFLARE_ACCOUNT_ID || "").trim(),
  cloudflareApiToken: (process.env.CLOUDFLARE_API_TOKEN || "").trim(),
  cloudflareImageModel: (process.env.CLOUDFLARE_IMAGE_MODEL || "@cf/black-forest-labs/flux-1-schnell").trim(),
  cloudflareImageEditModel: (process.env.CLOUDFLARE_IMAGE_EDIT_MODEL || "@cf/black-forest-labs/flux-2-klein-4b").trim(),
  cloudflareTextModel: (process.env.CLOUDFLARE_TEXT_MODEL || "@cf/openai/gpt-oss-20b").trim(),
  publicQuotaWindowHours: Number(process.env.PUBLIC_QUOTA_WINDOW_HOURS || 24),
  publicChatLimit: Number(process.env.PUBLIC_CHAT_LIMIT || 20),
  publicChatBurstLimit: Number(process.env.PUBLIC_CHAT_BURST_LIMIT || 5),
  publicChatBurstWindowSeconds: Number(process.env.PUBLIC_CHAT_BURST_WINDOW_SECONDS || 60),
  publicIpChatLimit: Number(process.env.PUBLIC_IP_CHAT_LIMIT || 0),
  publicImageLimit: Number(process.env.PUBLIC_IMAGE_LIMIT || 5),
  publicImageBurstLimit: Number(process.env.PUBLIC_IMAGE_BURST_LIMIT || 2),
  publicImageBurstWindowSeconds: Number(process.env.PUBLIC_IMAGE_BURST_WINDOW_SECONDS || 60),
  publicIpImageLimit: Number(process.env.PUBLIC_IP_IMAGE_LIMIT || 0),
  trustProxy: process.env.TRUST_PROXY === "1" || process.env.TRUST_PROXY === "true",
  defaultContextLimit: Number(process.env.CONTEXT_LIMIT || 262144),
  projectRoot: path.resolve(__dirname, "../.."),
});
