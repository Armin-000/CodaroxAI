import assert from "node:assert/strict";
import { test } from "node:test";

// Set keys before importing config. This test mocks upstream networking entirely:
// it checks fallback deadlines without sending anything to a real AI provider.
process.env.GEMINI_API_KEY = "test-only";
process.env.GROQ_API_KEY = "";
process.env.OPENROUTER_API_KEY = "";
process.env.CLOUDFLARE_API_TOKEN = "";
const { routeChat } = await import("../server/services/ai/modelRouter.js");

test("presentation-only provider deadline falls back instead of hanging indefinitely", async () => {
  const originalFetch = globalThis.fetch;
  let attempts = 0;
  globalThis.fetch = (url, options) => {
    attempts += 1;
    return new Promise((resolve, reject) => {
      if (options.signal?.aborted) reject(Object.assign(new Error("Aborted"), { name: "AbortError" }));
      else options.signal?.addEventListener("abort", () => reject(Object.assign(new Error("Aborted"), { name: "AbortError" })), { once: true });
    });
  };
  const start = Date.now();
  try {
    const result = await routeChat({
      body: { model: "auto", settings: { maxTokens: 500 }, messages: [{ role: "user", content: "test" }] },
      signal: new AbortController().signal,
      providerTimeoutMs: 25,
      handlers: { onReady() {}, onDelta() {}, onReplace() {}, onUsage() {}, onProviderError() {} },
      requestId: "test",
    });
    assert.equal(result.ok, false);
    assert.equal(result.status, 503);
    assert.equal(attempts, 2);
    assert.ok(Date.now() - start < 1500);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
