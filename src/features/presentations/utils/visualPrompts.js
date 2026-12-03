// A small, deterministic art director: works even when the text AI provider
// does not supply extra visual metadata. Artwork is always optional.
const ART_STYLES = {
  minimal: "refined editorial photography, disciplined composition, neutral tones, elegant natural light, restrained blue accent",
  academic: "high-end scientific editorial illustration, precise geometric composition, thoughtful deep blue palette, sophisticated visual hierarchy",
  business: "premium corporate conceptual photography, architectural structure, confident navy and teal palette, polished studio lighting",
};

export function artworkTargets(outline, mode) {
  if (mode === "none" || !Array.isArray(outline?.slides)) return [];
  const slides = outline.slides;
  const coverIndex = slides.findIndex((slide) => slide.layout === "cover");
  const targets = coverIndex >= 0 ? [coverIndex] : [0];
  if (mode === "cover-sections") {
    slides.forEach((slide, index) => {
      if (slide.layout === "section" && !targets.includes(index) && targets.length < 3) targets.push(index);
    });
  }
  return targets;
}

export function artworkPrompt(outline, slide) {
  const theme = ART_STYLES[outline?.style] || ART_STYLES.minimal;
  const topic = String(outline?.title || "presentation").slice(0, 120);
  const heading = String(slide?.title || topic).slice(0, 120);
  const subtitle = String(slide?.subtitle || "").slice(0, 160);
  return [
    "Create a sophisticated, original 16:9 visual artwork for a professional PowerPoint presentation.",
    `Subject: ${topic}. This scene: ${heading}. Supporting context: ${subtitle}.`,
    `Art direction: ${theme}.`,
    "Generate ONLY the artwork, never a slide, presentation layout or mockup of a document.",
    "One coherent visual scene with recognizable subject matter, not a poster, infographic, interface or title card.",
    "The finished slide uses the RIGHTMOST HALF of your image as a tall illustration panel. Put all meaningful visual subjects in the rightmost half and leave that area free of lettering.",
    "Absolutely no typography of any kind: no real or nonsense words, numbers, pseudo-text, graphs with labels, symbols resembling letters, logos, watermarks, fake UI, borders or captions.",
    "Avoid recognizable trademarks. Do not invent statistics or pretend the scene is documentary evidence.",
  ].join(" ").slice(0, 1800);
}

/**
 * Prepare an illustration for a portrait-like right panel. The generated source
 * is wide; cropping from its RIGHT edge intentionally discards its left title-
 * like region, which some image models produce despite text-free prompts.
 * Text remains a separate editable PowerPoint object.
 *
 * This is a view/export transformation only: the original artwork is preserved
 * in the saved outline, so older presentations benefit from the same crop.
 */
export async function artworkForRightPanel(dataUrl) {
  if (typeof dataUrl !== "string" || !/^data:image\/(?:png|jpeg);base64,/.test(dataUrl)) {
    throw new Error("The presentation artwork has an unsupported image format.");
  }
  if (typeof document === "undefined" || typeof Image === "undefined") {
    throw new Error("Artwork preparation requires the browser.");
  }
  const source = await new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Could not decode the presentation illustration."));
    image.src = dataUrl;
  });
  const targetRatio = 6.9 / 7.5;
  const cropWidth = Math.min(Math.floor(source.naturalWidth / 2), Math.round(source.naturalHeight * targetRatio));
  const cropHeight = Math.min(source.naturalHeight, Math.round(cropWidth / targetRatio));
  const left = source.naturalWidth - cropWidth;
  const top = Math.max(0, Math.floor((source.naturalHeight - cropHeight) / 2));
  // Bounded image dimensions and JPEG encoding keep export / IndexedDB safe.
  const scale = Math.min(1, 1050 / cropWidth, 1150 / cropHeight);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(cropWidth * scale));
  canvas.height = Math.max(1, Math.round(cropHeight * scale));
  const context = canvas.getContext("2d", { alpha: false });
  if (!context) throw new Error("Could not prepare the image canvas.");
  context.drawImage(source, left, top, cropWidth, cropHeight, 0, 0, canvas.width, canvas.height);
  const result = canvas.toDataURL("image/jpeg", 0.84);
  if (result.length > 2_500_000) throw new Error("The illustration is too large to export.");
  return result;
}
