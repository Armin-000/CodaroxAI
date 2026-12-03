import { randomUUID } from "node:crypto";
import { createPresentationOutline } from "./outlineService.js";
import { extractPresentationSources } from "./sourceExtractor.js";
import { reservePublicQuota, commitPublicQuota, releasePublicQuota } from "../quota/requestQuota.js";

// Jobs are intentionally short-lived and held in memory. The app uses a single
// Node server; server restarts invalidate outstanding jobs rather than silently
// returning an incorrect result. No source documents are persisted to disk.
export function createPresentationJobManager({
  extractSources = extractPresentationSources,
  createOutline = createPresentationOutline,
  reserve = reservePublicQuota,
  commit = commitPublicQuota,
  release = releasePublicQuota,
  maxConcurrent = 4,
  maxDurationMs = 4 * 60 * 1000,
  retentionMs = 10 * 60 * 1000,
} = {}) {
  const jobs = new Map();
  const activeFor = (visitorId) => [...jobs.values()].some((job) => job.visitorId === visitorId && job.status === "running");
  const activeCount = () => [...jobs.values()].filter((job) => job.status === "running").length;

  function prune() {
    const now = Date.now();
    for (const [id, job] of jobs) {
      if (job.status !== "running" && now - job.finishedAt > retentionMs) jobs.delete(id);
    }
  }

  function snapshot(job) {
    const result = { jobId: job.id, status: job.status, stage: job.stage, startedAt: job.startedAt };
    if (job.status === "completed") result.outline = job.outline;
    if (job.status === "failed") result.error = job.error;
    return result;
  }

  function start({ request, visitorId, ip }) {
    prune();
    if (activeFor(visitorId)) return { ok: false, status: 409, error: "You already have a presentation being generated." };
    if (activeCount() >= maxConcurrent) return { ok: false, status: 503, error: "Presentation Studio is busy. Please try again shortly." };
    const reservation = reserve({ scope: "chat", visitorId, ip });
    if (!reservation.ok) return { ok: false, status: reservation.status || 429, error: reservation.error, retryAfterMs: reservation.retryAfterMs };

    const controller = new AbortController();
    const job = {
      id: randomUUID(), visitorId, controller, startedAt: Date.now(), finishedAt: 0,
      status: "running", stage: "Reading source documents…", outline: null, error: "", cancelled: false,
    };
    jobs.set(job.id, job);
    const deadline = setTimeout(() => {
      job.deadlineReached = true;
      controller.abort();
    }, maxDurationMs);
    deadline.unref?.();

    // Running independently of the POST response avoids HTTP / reverse-proxy
    // timeouts while still using AbortSignal for cancellation and a hard deadline.
    void (async () => {
      try {
        const sources = await extractSources(request.documents);
        if (controller.signal.aborted) throw new Error("Presentation generation cancelled.");
        job.stage = "Preparing AI outline…";
        const outline = await createOutline({
          request, sources, signal: controller.signal,
          onProgress: (stage) => { if (!controller.signal.aborted && typeof stage === "string") job.stage = stage.slice(0, 120); },
        });
        if (controller.signal.aborted) throw new Error("Presentation generation cancelled.");
        job.status = "completed";
        job.stage = "Outline ready";
        job.outline = outline;
        commit({ scope: "chat", visitorId, reservationId: reservation.reservationId });
      } catch (error) {
        job.status = job.cancelled ? "cancelled" : "failed";
        job.stage = job.cancelled ? "Cancelled" : "Generation stopped";
        job.error = job.deadlineReached
          ? "No AI provider completed the outline within four minutes. Check your server's AI provider logs or try fewer slides."
          : error?.message || "Unable to generate presentation outline.";
        release({ scope: "chat", visitorId, reservationId: reservation.reservationId });
        if (!job.cancelled) console.warn(`[Codarox AI][presentation ${job.id.slice(0, 8)}] ${job.error}`);
      } finally {
        clearTimeout(deadline);
        job.finishedAt = Date.now();
        // Avoid retaining uploaded source bytes beyond this request closure.
      }
    })();
    return { ok: true, job: snapshot(job) };
  }

  function get({ id, visitorId }) {
    prune();
    const job = jobs.get(id);
    if (!job || job.visitorId !== visitorId) return null;
    return snapshot(job);
  }

  function cancel({ id, visitorId }) {
    const job = jobs.get(id);
    if (!job || job.visitorId !== visitorId) return false;
    if (job.status === "running") {
      job.cancelled = true;
      job.controller.abort();
    }
    return true;
  }
  return { start, get, cancel };
}

export const presentationJobs = createPresentationJobManager();
