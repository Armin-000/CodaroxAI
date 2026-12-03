export const PRESENTATION_STYLES = Object.freeze(["minimal", "academic", "business"]);
export const PRESENTATION_LANGUAGES = Object.freeze(["auto", "hr", "en"]);
export const SLIDE_LAYOUTS = Object.freeze(["cover", "section", "bullets", "two-column", "quote", "closing", "process", "comparison", "spotlight"]);
export const VISUAL_DENSITIES = Object.freeze(["text", "balanced", "visual"]);
export const IMAGE_MODES = Object.freeze(["none", "cover", "cover-sections"]);

// Only generated JPEG/PNG images are accepted. Bound both per-slide and total
// size so exporting cannot become an unbounded data-URL decoding operation.
const IMAGE_RE = /^data:image\/(jpeg|png);base64,([A-Za-z0-9+/]+={0,2})$/;
const IMAGE_MAX_LENGTH = 2_500_000;
function cleanArtwork(value) {
  if (typeof value !== "string" || value.length > IMAGE_MAX_LENGTH) return "";
  const match = IMAGE_RE.exec(value);
  if (!match) return "";
  const decoded = Buffer.from(match[2], "base64");
  if (decoded.length < 8 || decoded.length > 1_900_000) return "";
  const isJpeg = match[1] === "jpeg" && decoded[0] === 0xff && decoded[1] === 0xd8 && decoded[2] === 0xff;
  const isPng = match[1] === "png" && decoded.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  return isJpeg || isPng ? value : "";
}

function clean(value, max) {
  return typeof value === "string" ? value.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, "").trim().slice(0, max) : "";
}

function boundedInteger(value, min, max) {
  const number = Number(value);
  return Number.isInteger(number) && number >= min && number <= max ? number : null;
}

export function validatePresentationRequest(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("Invalid presentation request.");
  const topic = clean(input.topic, 1600);
  const slideCount = boundedInteger(input.slideCount, 5, 20);
  const style = input.style;
  const language = input.language || "auto";
  const visualDensity = input.visualDensity || "balanced";
  const imageMode = input.imageMode || "none";
  if (!VISUAL_DENSITIES.includes(visualDensity)) throw new Error("Invalid visual density.");
  if (!IMAGE_MODES.includes(imageMode)) throw new Error("Invalid image generation mode.");
  if (!slideCount) throw new Error("Choose between 5 and 20 slides.");
  if (!PRESENTATION_STYLES.includes(style)) throw new Error("Choose a supported presentation style.");
  if (!PRESENTATION_LANGUAGES.includes(language)) throw new Error("Choose a supported language.");
  const documents = input.documents ?? [];
  if (!Array.isArray(documents) || documents.length > 3) throw new Error("A presentation supports up to three documents.");
  if (!topic && documents.length === 0) throw new Error("Add a topic or at least one source document.");
  return { topic, slideCount, style, language, visualDensity, imageMode, documents };
}

export function validateOutline(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("Invalid presentation outline.");
  const title = clean(input.title, 120);
  const subtitle = clean(input.subtitle, 200);
  const style = input.style;
  const language = input.language || "auto";
  const visualDensity = VISUAL_DENSITIES.includes(input.visualDensity) ? input.visualDensity : "balanced";
  const imageMode = IMAGE_MODES.includes(input.imageMode) ? input.imageMode : "none";
  if (!title) throw new Error("The presentation needs a title.");
  if (!PRESENTATION_STYLES.includes(style)) throw new Error("Invalid presentation style.");
  if (!PRESENTATION_LANGUAGES.includes(language)) throw new Error("Invalid presentation language.");
  if (!Array.isArray(input.slides) || input.slides.length < 2 || input.slides.length > 20) throw new Error("An outline must have 2–20 slides.");
  const sources = Array.isArray(input.sources) ? input.sources.slice(0, 3).map((source) => ({
    id: clean(source?.id, 20),
    name: clean(source?.name, 150),
  })).filter((source) => source.id && source.name) : [];
  const sourceIds = new Set(sources.map((source) => source.id));
  let artworkBytes = 0;
  let artworkCount = 0;
  const slides = input.slides.map((raw, index) => {
    if (!raw || typeof raw !== "object") throw new Error(`Invalid slide ${index + 1}.`);
    const title = clean(raw.title, 125);
    if (!title) throw new Error(`Slide ${index + 1} needs a title.`);
    const layout = SLIDE_LAYOUTS.includes(raw.layout) ? raw.layout : index === 0 ? "cover" : "bullets";
    const points = Array.isArray(raw.points) ? raw.points.slice(0, 6).map((point) => clean(point, 220)).filter(Boolean) : [];
    const artwork = cleanArtwork(raw.artwork);
    if (artwork) { artworkBytes += artwork.length; artworkCount += 1; }
    const citations = Array.isArray(raw.citations) ? raw.citations.slice(0, 3).map((ref) => clean(ref, 20)).filter((id) => sourceIds.has(id)) : [];
    return {
      id: clean(raw.id, 40) || `slide-${index + 1}`,
      layout,
      title,
      subtitle: clean(raw.subtitle, 220),
      points,
      citations: [...new Set(citations)],
      artwork,
    };
  });
  if (artworkCount > 3 || artworkBytes > 5_500_000) throw new Error("A presentation supports up to three compact visual assets.");
  return { title, subtitle, style, language, visualDensity, imageMode, slides, sources };
}

export function extractJsonObject(text) {
  const value = String(text || "").trim();
  const plain = value.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try { return JSON.parse(plain); } catch { /* Providers sometimes surround JSON with explanation. */ }
  const start = plain.indexOf("{");
  const end = plain.lastIndexOf("}");
  if (start === -1 || end <= start) throw new Error("The AI did not return a structured outline. Please try again.");
  try { return JSON.parse(plain.slice(start, end + 1)); }
  catch { throw new Error("The AI returned an invalid outline. Please try again."); }
}
