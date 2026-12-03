import { randomUUID } from 'node:crypto';
import { generateForm } from './formGeneration.js';
import { reservePublicQuota, commitPublicQuota, releasePublicQuota } from '../quota/requestQuota.js';

export function createFormJobs({
  generate = generateForm, reserve = reservePublicQuota, commit = commitPublicQuota, release = releasePublicQuota,
  maxConcurrent = 3, maxDurationMs = 4 * 60_000, retentionMs = 10 * 60_000,
} = {}) {
  const jobs = new Map();
  const prune = () => {
    const now = Date.now();
    for (const [id, job] of jobs) if (job.status !== 'running' && now - job.finishedAt > retentionMs) jobs.delete(id);
  };
  const snapshot = (job) => ({
    jobId: job.id, status: job.status, stage: job.stage,
    ...(job.status === 'completed' ? { form: job.form } : {}),
    ...(job.status === 'failed' ? { error: job.error } : {}),
  });

  function start({ request, visitorId, ip }) {
    prune();
    if ([...jobs.values()].some((job) => job.visitorId === visitorId && job.status === 'running')) {
      return { ok: false, status: 409, error: 'You already have a form being generated.' };
    }
    if ([...jobs.values()].filter((job) => job.status === 'running').length >= maxConcurrent) {
      return { ok: false, status: 503, error: 'Forms Studio is busy. Please retry shortly.' };
    }
    const reservation = reserve({ scope: 'chat', visitorId, ip });
    if (!reservation.ok) return { ok: false, status: reservation.status || 429, error: reservation.error, retryAfterMs: reservation.retryAfterMs };
    const controller = new AbortController();
    const job = { id: randomUUID(), visitorId, status: 'running', stage: 'Preparing questions…', form: null, error: '', finishedAt: 0, controller };
    jobs.set(job.id, job);
    let deadline;
    const abortPromise = new Promise((_, reject) => {
      controller.signal.addEventListener('abort', () => reject(new Error('Form generation cancelled or timed out.')), { once: true });
    });
    deadline = setTimeout(() => controller.abort(), maxDurationMs);
    deadline.unref?.();
    void (async () => {
      try {
        const form = await Promise.race([
          generate({ request, signal: controller.signal, onProgress: (message) => { if (!controller.signal.aborted) job.stage = String(message).slice(0, 120); } }),
          abortPromise,
        ]);
        if (controller.signal.aborted) throw new Error('Form generation cancelled.');
        job.form = form;
        job.status = 'completed';
        job.stage = 'Form ready';
        commit({ scope: 'chat', visitorId, reservationId: reservation.reservationId });
      } catch (error) {
        const cancelled = controller.signal.aborted;
        job.status = cancelled && job.stage === 'Cancelling…' ? 'cancelled' : 'failed';
        job.stage = job.status === 'cancelled' ? 'Cancelled' : 'Generation stopped';
        job.error = cancelled && job.status === 'failed' ? 'Form generation timed out. Please try fewer questions.' : error?.message || 'Form generation failed.';
        release({ scope: 'chat', visitorId, reservationId: reservation.reservationId });
        if (job.status === 'failed') console.warn(`[Codarox AI][form ${job.id.slice(0, 8)}] ${job.error}`);
      } finally { clearTimeout(deadline); job.finishedAt = Date.now(); }
    })();
    return { ok: true, job: snapshot(job) };
  }
  function get({ id, visitorId }) {
    prune();
    const job = jobs.get(id);
    return job && job.visitorId === visitorId ? snapshot(job) : null;
  }
  function cancel({ id, visitorId }) {
    const job = jobs.get(id);
    if (!job || job.visitorId !== visitorId) return false;
    if (job.status === 'running') { job.stage = 'Cancelling…'; job.controller.abort(); }
    return true;
  }
  return { start, get, cancel };
}

export const formJobs = createFormJobs();
