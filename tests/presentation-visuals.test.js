import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { validateOutline, validatePresentationRequest } from "../server/services/presentations/presentationSchema.js";
import { generatePresentationBuffer } from "../server/services/presentations/pptxService.js";
import { artworkTargets, artworkPrompt, artworkForRightPanel } from "../src/features/presentations/utils/visualPrompts.js";

const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAFElEQVR4nGNU8k5nwAaYsIoOWgkAqrsA5HNSe/UAAAAASUVORK5CYII=";
const specimen = {
  title: "Elektronički računi", subtitle: "Pregled", style: "business", language: "hr",
  visualDensity: "visual", imageMode: "cover-sections", sources: [],
  slides: [
    { id: "a", layout: "cover", title: "Elektronički računi", subtitle: "Pregled usluge", artwork: PNG },
    { id: "b", layout: "section", title: "Aktivacija" },
    { id: "c", layout: "process", title: "Koraci", points: ["Prijava", "Potvrda", "Aktivacija"] },
    { id: "d", layout: "comparison", title: "Usporedba", points: ["Prije", "Nakon"] },
    { id: "e", layout: "spotlight", title: "Prednost", points: ["Jasna evidencija", "Dostupnost"] },
    { id: "f", layout: "closing", title: "Hvala na pažnji", points: [] },
  ],
};

test("backward-compatible presentation requests have safe defaults", () => {
  const old = validatePresentationRequest({ topic: "Demo", style: "minimal", slideCount: 10 });
  assert.equal(old.visualDensity, "balanced");
  assert.equal(old.imageMode, "none");
  assert.equal(validatePresentationRequest({ topic: "Demo", style: "academic", slideCount: 10, imageMode: "cover", visualDensity: "visual" }).imageMode, "cover");
  assert.throws(() => validatePresentationRequest({ topic: "Demo", style: "minimal", slideCount: 10, imageMode: "unlimited" }), /image generation/);
  assert.throws(() => validatePresentationRequest({ topic: "Demo", style: "minimal", slideCount: 10, visualDensity: "random" }), /visual density/);
});

test("new editable slide roles and artwork survive normalization", () => {
  const output = validateOutline(specimen);
  assert.deepEqual(output.slides.map((slide) => slide.layout), ["cover", "section", "process", "comparison", "spotlight", "closing"]);
  assert.equal(output.slides[0].artwork, PNG);
  assert.equal(output.visualDensity, "visual");
  assert.equal(output.imageMode, "cover-sections");
});

test("reject unsafe artwork and limit embedded assets", () => {
  const malicious = { ...specimen, slides: specimen.slides.map((s, i) => i === 0 ? { ...s, artwork: "data:image/svg+xml;base64,PHN2Zz4=" } : s) };
  assert.equal(validateOutline(malicious).slides[0].artwork, "");
  const four = { ...specimen, slides: specimen.slides.map((s, i) => i < 4 ? { ...s, artwork: PNG } : s) };
  assert.throws(() => validateOutline(four), /three compact visual assets/);
});

test("art director respects roles and opt-in image count", () => {
  assert.deepEqual(artworkTargets(specimen, "none"), []);
  assert.deepEqual(artworkTargets(specimen, "cover"), [0]);
  assert.deepEqual(artworkTargets(specimen, "cover-sections"), [0, 1]);
  assert.ok(artworkPrompt(specimen, specimen.slides[0]).includes("Absolutely no typography"));
  assert.ok(artworkPrompt(specimen, specimen.slides[0]).includes("RIGHTMOST HALF"));
  assert.ok(artworkPrompt(specimen, specimen.slides[0]).includes("Elektronički računi"));
});

test("PPTX includes native slide content and embedded visual media", async () => {
  const Pptx = createRequire(import.meta.url)("pptxgenjs");
  const buffer = await generatePresentationBuffer(specimen, () => new Pptx());
  assert.equal(buffer.toString("ascii", 0, 2), "PK");
  assert.ok(buffer.includes(Buffer.from("ppt/media/")), "expected embedded image(s)");
  assert.ok(buffer.includes(Buffer.from("ppt/slides/slide1.xml")));
  assert.ok(buffer.length > 12000);
  assert.ok(validateOutline(specimen).slides[1].artwork === "");
});


test("right-panel artwork crop discards the source's left side", async () => {
  const previousImage = globalThis.Image;
  const previousDocument = globalThis.document;
  let drawArgs;
  globalThis.Image = class {
    naturalWidth = 1600;
    naturalHeight = 900;
    set src(_value) { queueMicrotask(() => this.onload?.()); }
  };
  globalThis.document = {
    createElement(name) {
      assert.equal(name, "canvas");
      return {
        width: 0, height: 0,
        getContext(kind) {
          assert.equal(kind, "2d");
          return { drawImage(...args) { drawArgs = args; } };
        },
        toDataURL(mime) { assert.equal(mime, "image/jpeg"); return "data:image/jpeg;base64," + "AA=="; },
      };
    },
  };
  try {
    const value = await artworkForRightPanel(PNG);
    assert.ok(value.startsWith("data:image/jpeg;base64,"));
    assert.ok(drawArgs[1] >= 800, "left half should not be included in the visible art");
    assert.ok(drawArgs[3] <= 800, "source crop should use at most the right half");
    assert.ok(drawArgs[5] >= 0 && drawArgs[6] >= 0);
  } finally {
    globalThis.Image = previousImage;
    globalThis.document = previousDocument;
  }
});
