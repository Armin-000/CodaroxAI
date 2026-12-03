import { validateOutline } from "./presentationSchema.js";

// All typographic and diagram elements are native PowerPoint objects. Only
// optional artwork is rasterized; slide text never becomes part of an image.
const W = 13.333;
const H = 7.5;
const THEMES = Object.freeze({
  minimal: { bg: "F8F8F6", dark: "171C2A", ink: "161B28", muted: "636A78", accent: "5265D7", pale: "EDEFF8", line: "D8DCE5", paper: "FFFFFF", white: "FFFFFF" },
  academic: { bg: "F5F7FB", dark: "162B48", ink: "182943", muted: "67788C", accent: "326EBF", pale: "E5EDF9", line: "D7E2F0", paper: "FFFFFF", white: "FFFFFF" },
  business: { bg: "F4F8F9", dark: "102333", ink: "122934", muted: "59717C", accent: "168A9D", pale: "E0EEF0", line: "D3E1E5", paper: "FFFFFF", white: "FFFFFF" },
});
const FONT = "Aptos";
const HEAD = "Aptos Display";

function block(slide, pptx, x, y, w, h, color) {
  slide.addShape(pptx.ShapeType.rect, { x, y, w, h, line: { color, transparency: 100 }, fill: { color } });
}
function label(slide, value, x, y, w, h, options = {}) {
  if (!value) return;
  slide.addText(String(value), {
    x, y, w, h, margin: 0, fontFace: options.display ? HEAD : FONT,
    fontSize: 18, color: "161B28", breakLine: false, valign: "mid", ...options,
  });
}
function line(slide, pptx, x, y, w, color) {
  block(slide, pptx, x, y, w, 0.015, color);
}
function image(slide, source, x, y, w, h, altText) {
  if (!source) return false;
  slide.addImage({ data: source, x, y, w, h, sizing: { type: "cover", w, h }, altText });
  return true;
}
function motifVariant(seed = "presentation") {
  const value = String(seed || "presentation");
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) hash = (hash * 33 + value.charCodeAt(index)) % 4096;
  return hash % 4;
}
function motifPanel(slide, pptx, theme, x, y, w, h, seed) {
  block(slide, pptx, x, y, w, h, theme.accent);
  const variant = motifVariant(seed);
  const pale = theme.pale;
  const white = theme.white;
  if (variant === 0) {
    block(slide, pptx, x + w * 0.14, y + h * 0.13, w * 0.68, h * 0.72, pale);
    block(slide, pptx, x + w * 0.24, y + h * 0.21, w * 0.42, h * 0.028, theme.accent);
    block(slide, pptx, x + w * 0.24, y + h * 0.33, w * 0.58, h * 0.028, theme.dark);
    block(slide, pptx, x + w * 0.24, y + h * 0.46, w * 0.49, h * 0.028, theme.muted);
    block(slide, pptx, x + w * 0.59, y + h * 0.63, w * 0.16, h * 0.16, white);
  } else if (variant === 1) {
    block(slide, pptx, x + w * 0.11, y + h * 0.14, w * 0.75, h * 0.2, white);
    block(slide, pptx, x + w * 0.11, y + h * 0.4, w * 0.32, h * 0.32, pale);
    block(slide, pptx, x + w * 0.5, y + h * 0.41, w * 0.31, h * 0.08, theme.dark);
    block(slide, pptx, x + w * 0.5, y + h * 0.56, w * 0.21, h * 0.08, theme.muted);
    block(slide, pptx, x + w * 0.11, y + h * 0.4, w * 0.32, h * 0.06, theme.accent);
  } else if (variant === 2) {
    block(slide, pptx, x + w * 0.12, y + h * 0.16, w * 0.3, h * 0.53, white);
    block(slide, pptx, x + w * 0.49, y + h * 0.16, w * 0.36, h * 0.18, pale);
    block(slide, pptx, x + w * 0.49, y + h * 0.4, w * 0.36, h * 0.13, theme.dark);
    block(slide, pptx, x + w * 0.49, y + h * 0.58, w * 0.25, h * 0.1, theme.muted);
    block(slide, pptx, x + w * 0.49, y + h * 0.16, w * 0.36, h * 0.05, theme.accent);
  } else {
    block(slide, pptx, x + w * 0.14, y + h * 0.18, w * 0.62, h * 0.09, white);
    block(slide, pptx, x + w * 0.14, y + h * 0.34, w * 0.49, h * 0.09, pale);
    block(slide, pptx, x + w * 0.14, y + h * 0.5, w * 0.71, h * 0.09, theme.dark);
    block(slide, pptx, x + w * 0.14, y + h * 0.66, w * 0.41, h * 0.09, theme.muted);
  }
}
function hasMeaningfulPoints(points) {
  return Array.isArray(points) && points.some((point) => String(point || "").trim());
}
function isGratitudeSlide(entry) {
  const value = `${entry?.title || ""} ${entry?.subtitle || ""}`.toLowerCase();
  return /(^|\b)(hvala|zahvala|thank)/.test(value);
}
function titleSize(value, large = 36) {
  if (value.length > 85) return large - 12;
  if (value.length > 56) return large - 8;
  if (value.length > 35) return large - 4;
  return large;
}
function contentSize(value, max = 23) {
  if (value.length > 150) return 16;
  if (value.length > 100) return 18;
  if (value.length > 70) return 20;
  return max;
}
function footer(slide, pptx, theme, outline, entry, index) {
  const sourceNames = entry.citations.map((id) => outline.sources.find((s) => s.id === id)?.name).filter(Boolean);
  line(slide, pptx, 0.84, 6.84, 11.63, theme.line);
  label(slide, "CODAROX  /  PRESENTATION STUDIO", 0.86, 6.98, 4.7, 0.22, { fontSize: 8.8, bold: true, charSpacing: 1.1, color: theme.muted });
  if (sourceNames.length) label(slide, sourceNames.join(" · ").slice(0, 90), 6.15, 6.98, 5, 0.23, { fontSize: 8, color: theme.muted, align: "right" });
  label(slide, `${String(index + 1).padStart(2, "0")} / ${String(outline.slides.length).padStart(2, "0")}`, 11.65, 6.98, 0.78, 0.23, { fontSize: 9, color: theme.muted, align: "right" });
}
function regular(pptx, theme, outline, entry, index) {
  const slide = pptx.addSlide();
  slide.background = { color: theme.bg };
  block(slide, pptx, 0, 0, 0.09, H, theme.accent);
  label(slide, `${String(index + 1).padStart(2, "0")}  /  ${entry.layout.toUpperCase().replaceAll("-", " ")}`, 0.85, 0.46, 9, 0.3, { fontSize: 10, charSpacing: 1.4, bold: true, color: theme.accent });
  label(slide, entry.title, 0.85, 0.95, 11.65, 0.91, { display: true, fontSize: titleSize(entry.title, 36), bold: true, color: theme.ink, valign: "top" });
  if (entry.subtitle) label(slide, entry.subtitle, 0.86, 1.93, 11.4, 0.48, { fontSize: 16, color: theme.muted });
  footer(slide, pptx, theme, outline, entry, index);
  return slide;
}
function cover(pptx, theme, outline, entry) {
  const slide = pptx.addSlide();
  slide.background = { color: theme.dark };
  if (entry.artwork) {
    image(slide, entry.artwork, 6.43, 0, 6.9, H, `Illustration for ${entry.title}`);
    block(slide, pptx, 0, 0, 6.55, H, theme.dark);
  } else {
    motifPanel(slide, pptx, theme, 7.2, 0, 6.13, H, entry.title || outline.title);
  }
  block(slide, pptx, 0, 0, 0.13, H, theme.accent);
  label(slide, "CODAROX AI  /  PRESENTATION STUDIO", 0.92, 0.75, 5.4, 0.34, { fontSize: 10, bold: true, color: theme.white, charSpacing: 1.1 });
  block(slide, pptx, 0.92, 1.64, 0.72, 0.075, theme.accent);
  label(slide, entry.title, 0.9, 2.17, entry.artwork ? 5.15 : 5.8, 2.32, { fontSize: titleSize(entry.title, 46), display: true, color: theme.white, bold: true, valign: "mid" });
  label(slide, entry.subtitle || outline.subtitle, 0.93, 4.84, entry.artwork ? 5.0 : 5.75, 0.92, { fontSize: 18, color: "D4DDEA", valign: "top" });
  line(slide, pptx, 0.93, 6.68, 5.12, "617086");
  label(slide, `01 / ${String(outline.slides.length).padStart(2, "0")}`, 0.93, 6.91, 2.0, 0.24, { fontSize: 10, color: "D4DDEA" });
}
function section(pptx, theme, outline, entry, index) {
  const slide = pptx.addSlide();
  slide.background = { color: theme.dark };
  if (entry.artwork) {
    image(slide, entry.artwork, 7.38, 0, 5.95, H, `Illustration for ${entry.title}`);
    block(slide, pptx, 0, 0, 7.52, H, theme.dark);
  } else {
    motifPanel(slide, pptx, theme, 9.25, 0, 4.08, H, entry.title || `section-${index + 1}`);
  }
  block(slide, pptx, 0, 0, 0.13, H, theme.accent);
  label(slide, `SECTION  ${String(index + 1).padStart(2, "0")}`, 0.9, 1.35, 5.9, 0.3, { fontSize: 11, color: "CED9E7", bold: true, charSpacing: 1.8 });
  label(slide, entry.title, 0.9, 2.21, 6.18, 2.05, { display: true, fontSize: titleSize(entry.title, 45), bold: true, color: theme.white, valign: "mid" });
  label(slide, entry.subtitle, 0.93, 4.7, 6.04, 1.0, { fontSize: 18, color: "CED9E7" });
  label(slide, `${String(index + 1).padStart(2, "0")} / ${String(outline.slides.length).padStart(2, "0")}`, 0.93, 6.9, 1.6, 0.24, { fontSize: 10, color: "CED9E7" });
}
function bulletRows(slide, pptx, theme, items, x, y, w, maxH = 3.85) {
  const count = Math.max(items.length, 1);
  const step = Math.min(1.04, maxH / count);
  items.forEach((point, i) => {
    const yy = y + i * step;
    label(slide, String(i + 1).padStart(2, "0"), x, yy + 0.02, 0.5, 0.38, { fontSize: 13, bold: true, color: theme.accent });
    label(slide, point, x + 0.7, yy, w - 0.7, step - 0.08, { fontSize: contentSize(point, 22), color: theme.ink, valign: "mid" });
    if (i < count - 1) line(slide, pptx, x, yy + step - 0.055, w, theme.line);
  });
}
function twoColumns(slide, pptx, theme, items, kind = "two-column") {
  const middle = Math.ceil(items.length / 2);
  const sets = [items.slice(0, middle), items.slice(middle)];
  sets.forEach((group, column) => {
    const x = 0.84 + column * 6.08;
    block(slide, pptx, x, 2.85, 5.67, 3.59, column ? theme.pale : theme.paper);
    block(slide, pptx, x, 2.85, 5.67, 0.065, theme.accent);
    label(slide, kind === "comparison" ? `PERSPECTIVE ${String(column + 1).padStart(2, "0")}` : `GROUP ${String(column + 1).padStart(2, "0")}`, x + 0.34, 3.18, 4.95, 0.3, { fontSize: 11, bold: true, charSpacing: 1, color: theme.accent });
    group.forEach((item, idx) => {
      const step = 2.37 / Math.max(group.length, 1);
      const dense = group.join(" ").length > 320;
      const pointFont = dense ? Math.min(14, contentSize(item, 16)) : Math.min(18, contentSize(item, 18));
      label(slide, item, x + 0.34, 3.72 + idx * step, 4.97, step - 0.08, { fontSize: pointFont, color: theme.ink, valign: "mid" });
    });
  });
}
function process(slide, pptx, theme, points) {
  const items = points.slice(0, 5);
  const n = Math.max(items.length, 1);
  const width = 11.65 / n;
  line(slide, pptx, 0.86, 3.45, 11.65, theme.line);
  items.forEach((point, index) => {
    const x = 0.86 + index * width;
    block(slide, pptx, x, 3.38, 0.19, 0.19, theme.accent);
    label(slide, String(index + 1).padStart(2, "0"), x, 2.85, 1.2, 0.34, { fontSize: 15, bold: true, color: theme.accent });
    label(slide, point, x, 3.93, width - 0.2, 1.8, { fontSize: contentSize(point, 19), color: theme.ink, valign: "top" });
  });
}
function spotlight(slide, pptx, theme, points) {
  block(slide, pptx, 0.86, 2.87, 4.03, 3.55, theme.dark);
  label(slide, "01", 1.25, 3.17, 2.5, 1.35, { fontSize: 74, display: true, color: theme.white, bold: true });
  block(slide, pptx, 1.28, 5.64, 1.3, 0.085, theme.accent);
  label(slide, points[0] || "Key insight", 5.35, 3.04, 6.8, 1.73, { display: true, bold: true, fontSize: contentSize(points[0] || "", 28), color: theme.ink });
  points.slice(1, 4).forEach((point, i) => label(slide, point, 5.4, 5.1 + i * 0.37, 6.8, 0.32, { fontSize: 15, color: theme.muted }));
}
function closing(slide, pptx, theme, entry, points) {
  const items = points.filter(Boolean).slice(0, 3);
  if (!items.length) {
    block(slide, pptx, 0.9, 2.95, 1.35, 0.085, theme.accent);
    label(slide, isGratitudeSlide(entry) ? "HVALA" : "SUMMARY", 0.92, 3.2, 3.0, 0.3, { fontSize: 12, bold: true, charSpacing: 1.6, color: theme.accent });
    if (entry.subtitle) label(slide, entry.subtitle, 0.92, 3.72, 10.6, 0.5, { fontSize: 18, color: theme.muted });
    return;
  }
  const width = 11.65 / Math.max(items.length, 1);
  items.forEach((item, index) => {
    const x = 0.85 + index * width;
    block(slide, pptx, x, 2.85, width - 0.17, 3.62, index % 2 ? theme.pale : theme.paper);
    label(slide, String(index + 1).padStart(2, "0"), x + 0.27, 3.17, width - 0.5, 0.6, { fontSize: 24, bold: true, color: theme.accent });
    label(slide, item, x + 0.28, 4.03, width - 0.61, 1.77, { fontSize: contentSize(item, 19), bold: true, color: theme.ink, valign: "top" });
  });
}
function content(pptx, theme, outline, entry, index) {
  const slide = regular(pptx, theme, outline, entry, index);
  const points = Array.isArray(entry.points) ? entry.points.filter((point) => String(point || "").trim()) : [];
  switch (entry.layout) {
    case "two-column": case "comparison": twoColumns(slide, pptx, theme, points, entry.layout); break;
    case "process": process(slide, pptx, theme, points); break;
    case "spotlight": spotlight(slide, pptx, theme, points); break;
    case "quote":
      block(slide, pptx, 0.9, 2.88, 0.08, 3.0, theme.accent);
      label(slide, `“${points[0] || entry.subtitle || entry.title}”`, 1.34, 3.05, 10.83, 2.48, { fontSize: contentSize(points[0] || "", 33), display: true, bold: true, color: theme.ink });
      if (points[1]) label(slide, points[1], 1.37, 5.78, 10.0, 0.3, { fontSize: 16, color: theme.muted });
      break;
    case "closing": closing(slide, pptx, theme, entry, points); break;
    default: bulletRows(slide, pptx, theme, points, 0.9, 2.84, 11.47); break;
  }
}

export async function generatePresentationBuffer(rawOutline, createPresentation) {
  const outline = validateOutline(rawOutline);
  const pptx = createPresentation ? createPresentation() : new (await import("pptxgenjs")).default();
  pptx.layout = "LAYOUT_WIDE";
  pptx.author = "Codarox AI";
  pptx.title = outline.title;
  pptx.subject = "Editable presentation created with Codarox Presentation Studio";
  pptx.lang = outline.language === "hr" ? "hr-HR" : "en-US";
  pptx.theme = { headFontFace: HEAD, bodyFontFace: FONT, lang: pptx.lang };
  const theme = THEMES[outline.style];
  outline.slides.forEach((entry, index) => {
    if (index === 0 && entry.layout === "cover") cover(pptx, theme, outline, entry);
    else if (entry.layout === "section") section(pptx, theme, outline, entry, index);
    else content(pptx, theme, outline, entry, index);
  });
  return Buffer.from(await pptx.write({ outputType: "nodebuffer", compression: true }));
}
