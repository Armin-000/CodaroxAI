import assert from "node:assert/strict";
import { test } from "node:test";
import { createPresentationJobManager } from "../server/services/presentations/jobManager.js";

const tick = () => new Promise((resolve) => setTimeout(resolve, 10));
const request = { topic: "Test", documents: [] };

function harness(createOutline, options = {}) {
  const events = [];
  const manager = createPresentationJobManager({
    extractSources: async () => [],
    createOutline,
    reserve: ({ visitorId }) => { events.push(`reserve:${visitorId}`); return { ok: true, reservationId: "r1" }; },
    commit: ({ visitorId }) => { events.push(`commit:${visitorId}`); },
    release: ({ visitorId }) => { events.push(`release:${visitorId}`); },
    ...options,
  });
  return { manager, events };
}

test("background generation returns immediately, tracks status and commits once", async () => {
  let resolveGeneration;
  const { manager, events } = harness(({ onProgress }) => {
    onProgress("Generating slides with Google…");
    return new Promise((resolve) => { resolveGeneration = resolve; });
  });
  const created = manager.start({ request, visitorId: "visitor-A", ip: "127.0.0.1" });
  assert.equal(created.ok, true);
  assert.equal(created.job.status, "running");
  assert.equal(manager.get({ id: created.job.jobId, visitorId: "visitor-B" }), null);
  assert.equal(manager.start({ request, visitorId: "visitor-A" }).status, 409);
  await tick();
  assert.match(manager.get({ id: created.job.jobId, visitorId: "visitor-A" }).stage, /Google/);
  resolveGeneration({ title: "Real outline", slides: [] });
  await tick();
  assert.equal(manager.get({ id: created.job.jobId, visitorId: "visitor-A" }).status, "completed");
  assert.equal(events.filter((item) => item === "commit:visitor-A").length, 1);
  assert.equal(events.filter((item) => item === "release:visitor-A").length, 0);
});

test("cancel stops active job and returns quota to visitor", async () => {
  const { manager, events } = harness(({ signal }) => new Promise((resolve, reject) => {
    signal.addEventListener("abort", () => reject(Object.assign(new Error("Abort"), { name: "AbortError" })), { once: true });
  }));
  const result = manager.start({ request, visitorId: "visitor-C" });
  await tick();
  assert.equal(manager.cancel({ id: result.job.jobId, visitorId: "visitor-D" }), false);
  assert.equal(manager.cancel({ id: result.job.jobId, visitorId: "visitor-C" }), true);
  await tick();
  assert.equal(manager.get({ id: result.job.jobId, visitorId: "visitor-C" }).status, "cancelled");
  assert.deepEqual(events, ["reserve:visitor-C", "release:visitor-C"]);
});

test("generation failures return meaningful error and release quota", async () => {
  const { manager, events } = harness(async () => { throw new Error("Provider returned an invalid outline"); });
  const result = manager.start({ request, visitorId: "visitor-E" });
  await tick();
  const finished = manager.get({ id: result.job.jobId, visitorId: "visitor-E" });
  assert.equal(finished.status, "failed");
  assert.match(finished.error, /invalid outline/);
  assert.deepEqual(events, ["reserve:visitor-E", "release:visitor-E"]);
});

test("hard deadline ends stuck generation and releases quota", async () => {
  const { manager, events } = harness(({ signal }) => new Promise((resolve, reject) => {
    signal.addEventListener("abort", () => reject(Object.assign(new Error("Abort"), { name: "AbortError" })), { once: true });
  }), { maxDurationMs: 15 });
  const result = manager.start({ request, visitorId: "visitor-F" });
  await new Promise((resolve) => setTimeout(resolve, 50));
  const finished = manager.get({ id: result.job.jobId, visitorId: "visitor-F" });
  assert.equal(finished.status, "failed");
  assert.match(finished.error, /within four minutes/);
  assert.deepEqual(events, ["reserve:visitor-F", "release:visitor-F"]);
});

test("global concurrency cap refuses excess requests before reserving quota", async () => {
  const { manager, events } = harness(({ signal }) => new Promise((resolve, reject) => {
    signal.addEventListener("abort", () => reject(new Error("Cancelled")), { once: true });
  }), { maxConcurrent: 1 });
  const first = manager.start({ request, visitorId: "visitor-1" });
  assert.equal(first.ok, true);
  const second = manager.start({ request, visitorId: "visitor-2" });
  assert.equal(second.status, 503);
  assert.deepEqual(events, ["reserve:visitor-1"]);
  manager.cancel({ id: first.job.jobId, visitorId: "visitor-1" });
  await tick();
});
