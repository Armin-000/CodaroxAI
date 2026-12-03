import { extractPdfPages } from "../documents/documentService.js";

const MAX_SOURCE_BYTES = 7 * 1024 * 1024;
const MAX_TOTAL_BYTES = 15 * 1024 * 1024;
const MAX_TOTAL_SOURCE_CHARS = 30000;
const ALLOWED_TEXT = new Set(["txt", "md"]);

function decodeBase64Pdf(data) {
  const match = String(data || "").match(/^data:application\/pdf;base64,([A-Za-z0-9+/=]+)$/);
  if (!match) throw new Error("Invalid PDF encoding.");
  if (match[1].length > Math.ceil(MAX_SOURCE_BYTES * 4 / 3) + 4) throw new Error("PDF exceeds 7 MB.");
  const bytes = Buffer.from(match[1], "base64");
  if (bytes.length > MAX_SOURCE_BYTES || bytes.toString("ascii", 0, 5) !== "%PDF-") throw new Error("Invalid or oversized PDF.");
  return `data:application/pdf;base64,${bytes.toString("base64")}`;
}

export async function extractPresentationSources(documents) {
  const sources = [];
  let remaining = MAX_TOTAL_SOURCE_CHARS;
  let sourceBytes = 0;
  for (let i = 0; i < documents.length; i += 1) {
    const doc = documents[i];
    if (!doc || typeof doc !== "object") throw new Error("Invalid source document.");
    const name = String(doc.name || "Document").replace(/[<>\r\n]/g, " ").slice(0, 150);
    const ext = name.split(".").pop()?.toLowerCase() || "";
    let content = "";
    if (ext === "pdf" && doc.kind === "pdf") {
      const url = decodeBase64Pdf(doc.data);
      const result = await extractPdfPages(url);
      if (!result || !result.pages.some((page) => page.text)) throw new Error(`${name}: no readable text was found. Scanned PDFs require OCR, which is not supported yet.`);
      sourceBytes += Buffer.byteLength(url.slice(url.indexOf(",") + 1), "base64");
      content = result.pages.map((page) => `[Page ${page.page}] ${page.text}`).join("\n");
    } else if (ext === "docx" && doc.kind === "docx") {
      const raw = String(doc.data || "");
      const match = raw.match(/^data:application\/vnd\.openxmlformats-officedocument\.wordprocessingml\.document;base64,([A-Za-z0-9+/=]+)$/);
      if (!match || match[1].length > Math.ceil(MAX_SOURCE_BYTES * 4 / 3) + 4) throw new Error(`${name}: invalid or oversized DOCX.`);
      const buffer = Buffer.from(match[1], "base64");
      if (buffer.length > MAX_SOURCE_BYTES || buffer.toString("ascii", 0, 2) !== "PK") throw new Error(`${name}: invalid DOCX.`);
      const mammothModule = await import("mammoth");
      const extracted = await (mammothModule.default || mammothModule).extractRawText({ buffer });
      sourceBytes += buffer.length;
      content = extracted.value;
    } else if (ALLOWED_TEXT.has(ext) && doc.kind === "text") {
      if (typeof doc.text !== "string" || Buffer.byteLength(doc.text, "utf8") > 1024 * 1024) throw new Error(`${name}: text file must be under 1 MB.`);
      sourceBytes += Buffer.byteLength(doc.text, "utf8");
      content = doc.text;
    } else {
      throw new Error(`${name}: only PDF, DOCX, TXT and MD sources are supported.`);
    }
    if (sourceBytes > MAX_TOTAL_BYTES) throw new Error("Combined sources must be under 15 MB.");
    const normalized = content.replace(/\s+/g, " ").trim();
    if (!normalized) throw new Error(`${name}: document is empty.`);
    const text = normalized.slice(0, Math.min(remaining, 14000));
    if (!text) throw new Error("Combined document text exceeds the 30,000-character limit.");
    sources.push({ id: `src-${i + 1}`, name, text, truncated: text.length < normalized.length });
    remaining -= text.length;
  }
  return sources;
}
