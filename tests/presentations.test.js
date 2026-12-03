import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { extractJsonObject, validateOutline, validatePresentationRequest } from "../server/services/presentations/presentationSchema.js";
import { extractPresentationSources } from "../server/services/presentations/sourceExtractor.js";
import { generatePresentationBuffer } from "../server/services/presentations/pptxService.js";

const specimen = {
  title: "Distributed Systems",
  subtitle: "Research and applications",
  style: "minimal", language: "en", sources: [{ id: "src-1", name: "paper.txt" }],
  slides: [
    { id: "s1", layout: "cover", title: "Distributed Systems", subtitle: "Principles, architectures and tradeoffs", points: [], citations: [] },
    { id: "s2", layout: "bullets", title: "Core concepts", subtitle: "Building blocks", points: ["Coordination between nodes", "Reliable communication", "Consistency and availability"], citations: ["src-1"] },
    { id: "s3", layout: "two-column", title: "Key tradeoffs", subtitle: "Design decisions", points: ["Latency", "Throughput", "Fault tolerance", "Replication"], citations: [] },
    { id: "s4", layout: "quote", title: "Key insight", subtitle: "", points: ["No single architecture suits every workload."], citations: [] },
    { id: "s5", layout: "closing", title: "Conclusion", subtitle: "", points: ["Design for real requirements", "Test reliability under load"], citations: ["src-1"] },
  ],
};

test("request limits and expected source bounds", () => {
  assert.equal(validatePresentationRequest({ topic: "Test", slideCount: 10, style: "minimal" }).slideCount, 10);
  assert.throws(() => validatePresentationRequest({ topic: "", slideCount: 21, style: "minimal" }), /between 5 and 20/);
  assert.throws(() => validatePresentationRequest({ topic: "Test", slideCount: 10, style: "mystery" }), /style/);
  assert.throws(() => validatePresentationRequest({ topic: "Test", slideCount: 10, style: "minimal", documents: [{}, {}, {}, {}] }), /three/);
});

test("outline normalizes, filters and enforces limits", () => {
  const clean = validateOutline(specimen);
  assert.equal(clean.slides.length, 5);
  assert.deepEqual(clean.slides[1].citations, ["src-1"]);
  assert.deepEqual(validateOutline({ ...specimen, slides: [specimen.slides[0], { ...specimen.slides[1], citations: ["made-up", "src-1"] }] }).slides[1].citations, ["src-1"]);
  assert.throws(() => validateOutline({ ...specimen, slides: [specimen.slides[0]] }), /2–20/);
});

test("JSON extraction strips only optional wrappers", () => {
  assert.deepEqual(extractJsonObject('```json\n{"title":"Test"}\n```'), { title: "Test" });
  assert.deepEqual(extractJsonObject('Result:\n{"title":"Test"}\nDone'), { title: "Test" });
  assert.throws(() => extractJsonObject("not JSON"), /structured outline/);
});

test("plain-text source extraction bounds content", async () => {
  const [source] = await extractPresentationSources([{ name: "research.txt", kind: "text", text: "A long research text about latency. ".repeat(2000) }]);
  assert.equal(source.id, "src-1");
  assert.ok(source.text.length <= 14000);
  assert.equal(source.truncated, true);
  await assert.rejects(extractPresentationSources([{ name: "virus.exe", kind: "text", text: "Test" }]), /only PDF/);
});

test("editable widescreen PowerPoint output is a valid zip container", async () => {
  // Inject the renderer to keep the unit test runnable when dependencies are
  // installed globally rather than in this sandbox's project node_modules.
  const require = createRequire(import.meta.url);
  const PptxGen = require("pptxgenjs");
  const buffer = await generatePresentationBuffer(specimen, () => new PptxGen());
  assert.ok(Buffer.isBuffer(buffer));
  assert.ok(buffer.length > 9000);
  assert.equal(buffer.toString("ascii", 0, 2), "PK");
  if (process.env.TEST_PPTX_OUTPUT) {
    const { writeFile } = await import("node:fs/promises");
    await writeFile(process.env.TEST_PPTX_OUTPUT, buffer);
  }
});


test("all three themes produce a 20-slide editable deck", async () => {
  const require = createRequire(import.meta.url);
  const PptxGen = require("pptxgenjs");
  for (const style of ["minimal", "academic", "business"]) {
    const template = specimen.slides.slice(0, 4);
    const slides = Array.from({ length: 20 }, (_, index) => ({
      ...template[index % template.length],
      id: `${style}-${index}`,
      layout: index === 0 ? "cover" : index === 19 ? "closing" : template[index % template.length].layout,
    }));
    const buffer = await generatePresentationBuffer({ ...specimen, style, slides }, () => new PptxGen());
    assert.ok(buffer.length > 40000);
    assert.equal(buffer.toString("ascii", 0, 2), "PK");
  }
});
