import { validateOutline, validatePresentationRequest } from "../services/presentations/presentationSchema.js";
import { generatePresentationBuffer } from "../services/presentations/pptxService.js";
import { presentationJobs } from "../services/presentations/jobManager.js";

function errorResponse(res, error) {
  const status = Number(error?.status);
  return res.status([400, 413, 429, 502, 503].includes(status) ? status : 422).json({ error: error?.message || "Presentation request failed." });
}

export function outlineController(req, res) {
  let input;
  try { input = validatePresentationRequest(req.body); }
  catch (error) { return res.status(400).json({ error: error.message }); }

  const result = presentationJobs.start({ request: input, visitorId: req.codaroxVisitorId, ip: req.ip });
  res.setHeader("Cache-Control", "no-store");
  if (!result.ok) return res.status(result.status).json({ error: result.error, retryAfterMs: result.retryAfterMs });
  return res.status(202).json(result.job);
}

export function outlineStatusController(req, res) {
  const job = presentationJobs.get({ id: req.params.jobId, visitorId: req.codaroxVisitorId });
  res.setHeader("Cache-Control", "no-store");
  if (!job) return res.status(404).json({ error: "Presentation job not found. It may have expired after a server restart." });
  return res.json(job);
}

export function cancelOutlineController(req, res) {
  const cancelled = presentationJobs.cancel({ id: req.params.jobId, visitorId: req.codaroxVisitorId });
  return cancelled ? res.status(204).end() : res.status(404).json({ error: "Presentation job not found." });
}

// Export is computational rather than AI-intensive. A per-visitor throttle prevents
// repeated rendering without consuming a second chat quota for the same deck.
const exportAttempts = new Map();
export async function exportController(req, res) {
  let outline;
  try { outline = validateOutline(req.body); }
  catch (error) { return res.status(400).json({ error: error.message }); }
  const key = req.codaroxVisitorId;
  const now = Date.now();
  const recent = (exportAttempts.get(key) || []).filter((time) => now - time < 60000);
  if (recent.length >= 8) return res.status(429).json({ error: "Too many exports. Please try again shortly." });
  recent.push(now);
  exportAttempts.set(key, recent);
  if (exportAttempts.size > 5000) {
    for (const [visitorId, times] of exportAttempts) {
      if (times.every((time) => now - time >= 60000)) exportAttempts.delete(visitorId);
    }
  }
  try {
    const buffer = await generatePresentationBuffer(outline);
    const safeName = outline.title.normalize("NFKD").replace(/[^a-zA-Z0-9 _-]/g, "").replace(/\s+/g, "-").slice(0, 65) || "Codarox-Presentation";
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.presentationml.presentation");
    res.setHeader("Content-Disposition", `attachment; filename="${safeName}.pptx"`);
    res.setHeader("Cache-Control", "no-store");
    return res.send(buffer);
  } catch (error) {
    console.error("[Codarox AI] PPTX export failed:", error);
    return res.status(500).json({ error: "Unable to export presentation." });
  }
}
