import { getPublicQuota } from "../services/quota/requestQuota.js";

export function quotaController(req, res) {
  res.setHeader("Cache-Control", "no-store");
  return res.json({
    ok: true,
    quota: getPublicQuota(req.codaroxVisitorId),
  });
}
