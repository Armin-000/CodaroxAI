import { Router } from "express";
import { env } from "../config/env.js";

export const healthRouter = Router();
healthRouter.get("/", (_req, res) => {
  const providers = {
    google: Boolean(env.geminiApiKey),
    groq: Boolean(env.groqApiKey),
    cloudflare: Boolean(env.cloudflareAccountId && env.cloudflareApiToken),
    openrouter: Boolean(env.openRouterApiKey),
  };
  const configured = Object.entries(providers).filter(([, enabled]) => enabled).map(([name]) => name);

  res.json({
    ok: true,
    provider: configured.length > 1 ? "Multi-provider" : configured[0] || "none",
    model: "auto",
    contextLimit: env.defaultContextLimit,
    providers,
  });
});
