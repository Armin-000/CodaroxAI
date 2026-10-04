import { env } from "../config/env.js";

export async function openRouterStatusController(_req, res) {
  if (!env.openRouterApiKey) {
    return res.status(503).json({ ok: false, error: "OpenRouter is not configured." });
  }

  try {
    const response = await fetch("https://openrouter.ai/api/v1/key", {
      headers: { Authorization: `Bearer ${env.openRouterApiKey}` },
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      return res.status(response.status).json({
        ok: false,
        error: payload?.error?.message || payload?.message || `OpenRouter status failed (${response.status}).`,
      });
    }

    const data = payload?.data || {};
    // Keep account usage/credit details server-side. The UI only needs health/tier state.
    return res.json({
      ok: true,
      provider: "OpenRouter",
      isFreeTier: Boolean(data.is_free_tier),
    });
  } catch (error) {
    console.error("OpenRouter status error:", error);
    return res.status(502).json({ ok: false, error: "Unable to read OpenRouter status." });
  }
}
