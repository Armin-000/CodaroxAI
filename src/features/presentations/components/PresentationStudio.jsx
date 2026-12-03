import { useEffect, useState } from "react";
import {
  ArrowLeft, ArrowUpRight, CheckCircle2, ChevronDown, Clock3, Download, FilePlus2,
  FileText, Layers3, LoaderCircle, Plus, Presentation, Redo2, RotateCcw, Sparkles, Trash2, Undo2, UploadCloud, X,
} from "lucide-react";
import { useApp } from "../../../app/AppContext.jsx";
import { SlideRailList } from "./SlideRailList.jsx";
import { UploadFilesDialog } from "../../uploads/components/UploadFilesDialog.jsx";

const styles = [
  { id: "minimal", label: "Minimal", detail: "Editorial, clean" },
  { id: "academic", label: "Academic", detail: "Research, clarity" },
  { id: "business", label: "Business", detail: "Bold, structured" },
];
const layouts = [
  { value: "cover", label: "Cover" },
  { value: "section", label: "Section" },
  { value: "bullets", label: "Key points" },
  { value: "two-column", label: "Two columns" },
  { value: "quote", label: "Quote" },
  { value: "process", label: "Process / steps" },
  { value: "comparison", label: "Comparison" },
  { value: "spotlight", label: "Spotlight" },
  { value: "closing", label: "Summary" },
];

function motifVariant(seed) {
  const value = String(seed || "presentation");
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) hash = (hash * 33 + value.charCodeAt(index)) % 4096;
  return hash % 4;
}

function PreviewMotif({ slide }) {
  const variant = motifVariant(`${slide.id || ""}:${slide.title || ""}:${slide.layout || ""}`);
  return (
    <div className={`ps-slide-art-motif ps-slide-art-motif-v${variant}`} aria-hidden="true">
      <span />
      <span />
      <span />
      <span />
    </div>
  );
}

function isGratitudeSlide(slide) {
  const value = `${slide?.title || ""} ${slide?.subtitle || ""}`.toLowerCase();
  return /(^|\b)(hvala|zahvala|thank)/.test(value);
}

function DeckPreview({ outline, slide, index }) {
  const isDark = slide.layout === "cover" || slide.layout === "section";
  const points = (slide.points || []).filter(Boolean);
  const hasArtwork = isDark && Boolean(slide.artwork);
  const roles = { process: "PROCESS", comparison: "COMPARISON", spotlight: "SPOTLIGHT" };
  const isColumns = !isDark && ["two-column", "comparison"].includes(slide.layout);
  const columnMiddle = Math.ceil(points.length / 2);
  const columns = [points.slice(0, columnMiddle), points.slice(columnMiddle)];
  const denseColumns = columns.some((group) => group.join(" ").length > 320);
  const showClosingStatement = !isDark && slide.layout === "closing" && points.length === 0;
  const gratitude = isGratitudeSlide(slide);
  return (
    <div className={`ps-slide ps-theme-${outline.style} ${isDark ? "ps-slide-dark" : ""} ${hasArtwork ? "ps-has-artwork" : ""}`} aria-label={`Preview of slide ${index + 1}`}>
      {isDark && <div className="ps-slide-art-panel" aria-hidden="true">
        {hasArtwork ? <img src={slide.artwork} alt="" draggable="false" /> : <PreviewMotif slide={slide} />}
      </div>}
      <div className="ps-slide-bar" />
      <div className={`ps-slide-inner ${isColumns ? "ps-slide-inner-columns" : ""} ${isColumns && slide.title.length > 72 ? "ps-slide-inner-long-title" : ""}`}>
        <div className="ps-slide-overline">{slide.layout === "section" ? `SECTION ${String(index + 1).padStart(2, "0")}` : isDark ? "CODAROX AI / PRESENTATION STUDIO" : roles[slide.layout] || "PRESENTATION"}</div>
        <div className="ps-slide-heading">{slide.title}</div>
        {slide.subtitle && <div className="ps-slide-subtitle">{slide.subtitle}</div>}
        {isColumns && (
          <div className={`ps-slide-column-layout ${denseColumns ? "ps-slide-column-layout-dense" : ""}`}>
            {columns.map((group, column) => (
              <div className="ps-slide-column" key={column}>
                <div className="ps-slide-column-label">{slide.layout === "comparison" ? "PERSPECTIVE" : "GROUP"} {String(column + 1).padStart(2, "0")}</div>
                <div className="ps-slide-column-items">
                  {group.map((point, item) => <div className="ps-slide-column-item" key={item}>{point}</div>)}
                </div>
              </div>
            ))}
          </div>
        )}
        {!isDark && slide.layout === "quote" && <blockquote className="ps-slide-quote">“{points[0]}”</blockquote>}
        {!isDark && slide.layout === "process" && <div className="ps-slide-process">{points.slice(0, 5).map((point, i) => <div key={i}><strong>{String(i + 1).padStart(2, "0")}</strong><span>{point}</span></div>)}</div>}
        {!isDark && slide.layout === "spotlight" && <div className="ps-slide-spotlight"><strong>01</strong><div><b>{points[0]}</b>{points.slice(1, 3).map((point, i) => <span key={i}>{point}</span>)}</div></div>}
        {!isDark && showClosingStatement && (
          <div className="ps-slide-closing-note">
            <div className="ps-slide-closing-kicker">{gratitude ? "HVALA" : "SUMMARY"}</div>
            {slide.subtitle && <div className="ps-slide-closing-copy">{slide.subtitle}</div>}
          </div>
        )}
        {!isDark && !showClosingStatement && !["quote", "process", "spotlight", "two-column", "comparison"].includes(slide.layout) && (
          <div className={`ps-slide-points ${slide.layout === "closing" ? "ps-points-summary" : ""}`}>
            {points.map((point, n) => <div key={n} className="ps-slide-point"><span className="ps-point-dot" />{point}</div>)}
          </div>
        )}
        <div className="ps-slide-footer"><span>CODAROX / PRESENTATION STUDIO</span><span>{String(index + 1).padStart(2, "0")} / {String(outline.slides.length).padStart(2, "0")}</span></div>
      </div>
    </div>
  );
}

function SourceList({ studio, chatDocuments }) {
  return (
    <div className="ps-source-block">
      <div className="ps-field-heading"><label>Source documents <span>Optional</span></label><span>{studio.documents.length}/3</span></div>
      <UploadFilesDialog
        inline
        files={studio.documents}
        onFilesChange={studio.addFiles}
        onFileRemove={(id) => studio.setDocuments((items) => items.filter((item) => item.id !== id))}
        accept=".pdf,.docx,.txt,.md"
        helpText="PDF, DOCX, TXT and MD documents."
        limitText="Up to 3 source documents · 7 MB each · 15 MB total."
        title="Upload files"
        error={studio.error}
      />
      {chatDocuments.length > 0 && studio.documents.length < 3 && (
        <button type="button" className="ps-import-button" onClick={() => studio.importChatDocuments(chatDocuments)}>
          <FilePlus2 size={15} /> Use documents from chat
        </button>
      )}
    </div>
  );
}

function StudioHome({ studio }) {
  return (
    <div className="ps-home">
      <div className="ps-home-inner">
        <header className="ps-home-header">
          <div>
            <div className="ps-eyebrow"><Presentation size={14} /> YOUR WORKSPACE</div>
            <h1>Presentation Studio</h1>
            <p>Create editable PowerPoint presentations from ideas and documents.</p>
          </div>
          <button className="ps-primary-button" type="button" onClick={studio.newPresentation}>
            <Plus size={17} /> New presentation
          </button>
        </header>
        <section className="ps-library" aria-labelledby="ps-library-heading">
          <div className="ps-library-heading">
            <div><h2 id="ps-library-heading">Your presentations</h2><p>Pick up where you left off.</p></div>
            <span>{studio.library.length} saved</span>
          </div>
          {studio.libraryLoading ? (
            <p className="ps-library-message" role="status">Loading presentations…</p>
          ) : studio.library.length === 0 ? (
            <div className="ps-library-empty">
              <Layers3 size={23} aria-hidden="true" />
              <strong>No presentations yet</strong>
              <p>Start a new presentation and it will appear here automatically.</p>
              <button type="button" onClick={studio.newPresentation}>Create your first presentation</button>
            </div>
          ) : (
            <div className="ps-library-grid">
              {studio.library.map((entry) => {
                const outline = entry.outline;
                const slides = Array.isArray(outline?.slides) ? outline.slides : [];
                const cover = slides[0] || { id: "cover", title: outline?.title || "Untitled presentation", subtitle: "", points: [], layout: "cover" };
                const theme = styles.find((option) => option.id === outline?.style) || styles[0];
                const previewOutline = { ...outline, style: theme.id, slides: slides.length > 0 ? slides : [cover] };
                const sources = Array.isArray(outline?.sources) ? outline.sources.length : 0;
                const title = outline?.title || "Untitled presentation";
                const updated = new Date(entry.updatedAt);
                const updatedLabel = Number.isNaN(updated.getTime())
                  ? "Recently"
                  : updated.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });

                return (
                  <article className="ps-library-card" key={entry.id}>
                    <button type="button" className="ps-library-open" onClick={() => studio.openDeck(entry)}
                      aria-label={`Open ${title}`}>
                      <div className="ps-library-thumb" aria-hidden="true">
                        <DeckPreview outline={previewOutline} slide={cover} index={0} />
                      </div>
                      <div className="ps-library-details">
                        <div className="ps-library-title-line">
                          <strong>{title}</strong>
                          <ArrowUpRight size={16} aria-hidden="true" />
                        </div>
                        <div className="ps-library-facts">
                          <span>{slides.length} {slides.length === 1 ? "slide" : "slides"}</span>
                          <span aria-hidden="true">·</span>
                          <span>{theme.label}</span>
                          {sources > 0 && <><span aria-hidden="true">·</span><span>{sources} {sources === 1 ? "source" : "sources"}</span></>}
                        </div>
                        <small className="ps-library-updated"><Clock3 size={12} aria-hidden="true" /> Updated {updatedLabel}</small>
                      </div>
                    </button>
                    <button type="button" className="ps-library-delete" onClick={() => studio.deleteDeck(entry.id)}
                      aria-label={`Delete ${title}`} title="Delete presentation">
                      <Trash2 size={16} aria-hidden="true" />
                    </button>
                  </article>
                );
              })}
            </div>
          )}
          {studio.libraryError && <p className="ps-library-warning" role="alert">{studio.libraryError}</p>}
          <p className="ps-library-privacy">Saved on this device in this browser. Presentation history is separate from conversations and is not synced between devices. Original uploaded documents are not retained in history.</p>
        </section>
      </div>
    </div>
  );
}

function Configuration({ studio, app }) {
  const [slideCountDraft, setSlideCountDraft] = useState(String(studio.slideCount));
  const isSlideCountValid = /^(?:[5-9]|1[0-9]|20)$/.test(slideCountDraft);

  useEffect(() => {
    setSlideCountDraft(String(studio.slideCount));
  }, [studio.slideCount]);

  function handleSlideCountChange(event) {
    const nextValue = event.target.value;
    setSlideCountDraft(nextValue);
    if (/^(?:[5-9]|1[0-9]|20)$/.test(nextValue)) {
      studio.setSlideCount(Number(nextValue));
    }
  }

  return (
    <div className="ps-config">
      <button type="button" className="ps-back-button ps-config-back" onClick={studio.goHome}><ArrowLeft size={16} /> All presentations</button>
      <div className="ps-form-layout">
        <div className="ps-config-main">
          <div className="ps-page-intro">
            <div className="ps-eyebrow"><Sparkles size={14} /> YOUR CREATIVE WORKSPACE</div>
            <h1>Presentation Studio</h1>
            <p>Turn ideas and documents into polished, editable PowerPoint slides.</p>
          </div>
          <section className="ps-form-primary">
            <label htmlFor="ps-topic">What would you like to present?</label>
            <textarea
              id="ps-topic" className="ps-topic-input" rows={5} maxLength={1600}
              placeholder="e.g. An academic presentation about distributed systems: research question, methodology, results and conclusion…"
              value={studio.topic} onChange={(event) => studio.setTopic(event.target.value)}
            />
            <SourceList studio={studio} chatDocuments={app.activeDocuments} />
          </section>
        </div>
        <aside className="ps-form-options">
          <div className="ps-options-heading"><Layers3 size={17} /> Presentation settings</div>
          <div className="ps-field">
            <label htmlFor="ps-slide-count">Number of slides</label>
            <input
              id="ps-slide-count"
              className="ps-slide-count-input"
              type="number"
              inputMode="numeric"
              min={5}
              max={20}
              step={1}
              value={slideCountDraft}
              onChange={handleSlideCountChange}
              aria-invalid={!isSlideCountValid}
              aria-describedby="ps-slide-count-help"
            />
            <div id="ps-slide-count-help" className={`ps-field-note${isSlideCountValid ? "" : " ps-field-note-error"}`}>
              {isSlideCountValid ? "Enter 5–20 slides." : "Enter a whole number from 5 to 20."}
            </div>
          </div>
          <div className="ps-field"><label htmlFor="ps-language">Language</label>
            <div className="ps-select-wrap"><select id="ps-language" value={studio.language} onChange={(event) => studio.setLanguage(event.target.value)}>
              <option value="auto">Auto detect</option><option value="hr">Croatian</option><option value="en">English</option>
            </select><ChevronDown size={16}/></div>
          </div>
          <div className="ps-field"><label htmlFor="ps-visual-density">Visual richness</label>
            <div className="ps-select-wrap"><select id="ps-visual-density" value={studio.visualDensity} onChange={(event) => studio.setVisualDensity(event.target.value)}>
              <option value="text">Text-first</option><option value="balanced">Balanced</option><option value="visual">More visual</option>
            </select><ChevronDown size={16}/></div>
          </div>
          <div className="ps-field"><label htmlFor="ps-image-mode">AI-generated artwork</label>
            <div className="ps-select-wrap"><select id="ps-image-mode" value={studio.imageMode} onChange={(event) => studio.setImageMode(event.target.value)}>
              <option value="none">None — editable graphic layouts only</option>
              <option value="cover">Cover image</option>
              <option value="cover-sections">Cover + section images (max 3)</option>
            </select><ChevronDown size={16}/></div>
            <div className="ps-field-note">Uses the existing Cloudflare image provider and image quota. Artwork is optional; text remains editable.</div>
          </div>
          <div className="ps-field"><label>Design style</label>
            <div className="ps-style-list">{styles.map((option) => (
              <button key={option.id} type="button" className={`ps-style-card ${studio.style === option.id ? "selected" : ""}`}
                aria-pressed={studio.style === option.id} onClick={() => studio.setStyle(option.id)}>
                <span className={`ps-style-swatch ps-theme-${option.id}`}><span/><span/><span/></span>
                <span className="ps-style-copy"><strong>{option.label}</strong><small>{option.detail}</small></span>
                {studio.style === option.id && <CheckCircle2 size={17} />}
              </button>
            ))}</div>
          </div>
        </aside>
      </div>
      <div className="ps-form-bottom">
        <p>AI creates an editable outline first. Review every slide before exporting.</p>
        <button className="ps-primary-button" type="button" disabled={studio.status === "generating" || !isSlideCountValid || (!studio.topic.trim() && !studio.documents.length)} onClick={studio.generateOutline}>
          {studio.status === "generating" ? <LoaderCircle className="ps-spin" size={17} /> : <Sparkles size={17} />}
          {studio.status === "generating" ? "Creating outline…" : "Generate outline"}
        </button>
        {studio.status === "generating" && (
          <>
            <span className="ps-generation-status" role="status" aria-live="polite">{studio.generationStage}</span>
            <button type="button" className="ps-text-button" onClick={studio.cancelGeneration}>Cancel</button>
          </>
        )}
      </div>
    </div>
  );
}

function SlideEditor({ studio, slide }) {
  const index = studio.selectedSlide;
  const update = (patch) => studio.updateSlide(index, patch);
  return (
    <section className="ps-edit-panel" aria-label="Edit selected slide">
      <div className="ps-edit-heading"><div><small>EDIT SLIDE</small><strong>{String(index + 1).padStart(2, "0")}</strong></div><span>All text is editable</span></div>
      <div className="ps-field"><label htmlFor="ps-layout">Layout</label><div className="ps-select-wrap">
        <select id="ps-layout" value={slide.layout} onChange={(event) => update({ layout: event.target.value })}>
          {layouts.map((layout) => <option value={layout.value} key={layout.value}>{layout.label}</option>)}
        </select><ChevronDown size={16}/></div></div>
      <div className="ps-field"><label htmlFor="ps-title">Slide title</label><input id="ps-title" type="text" maxLength={125} value={slide.title} onChange={(event) => update({ title: event.target.value })}/></div>
      <div className="ps-field"><label htmlFor="ps-subtitle">Subtitle</label><textarea id="ps-subtitle" rows={2} maxLength={220} value={slide.subtitle} onChange={(event) => update({ subtitle: event.target.value })}/></div>
      {(slide.layout === "cover" || slide.layout === "section") && slide.artwork && (
        <div className="ps-field">
          <button type="button" className="ps-remove-artwork" onClick={() => update({ artwork: "" })}>Remove generated illustration</button>
          <small className="ps-artwork-help">Generated images may contain unintended markings. Removing one keeps all editable text.</small>
        </div>
      )}
      {slide.layout !== "cover" && slide.layout !== "section" && (
        <div className="ps-field"><label>Key points <span>One per line, up to 6</span></label>
          <textarea className="ps-points-input" rows={8} value={slide.points.join("\n")}
            onChange={(event) => update({ points: event.target.value.split("\n").slice(0, 6) })}
            aria-label="Slide key points"/>
        </div>
      )}
    </section>
  );
}

function Workspace({ studio }) {
  const outline = studio.outline;
  const slide = outline.slides[studio.selectedSlide] || outline.slides[0];
  return (
    <div className="ps-workspace">
      <div className="ps-workspace-header">
        <button type="button" className="ps-back-button ps-workspace-back" onClick={studio.goHome} aria-label="All presentations"><ArrowLeft size={16}/><span>All presentations</span></button>
        <div className="ps-deck-label"><span>OUTLINE READY · {studio.saveState === "saving" ? "SAVING…" : studio.saveState === "error" ? "SAVE FAILED" : "SAVED LOCALLY"}</span><input aria-label="Presentation title" value={outline.title} maxLength={120} onChange={(event) => studio.updateDeck({ title: event.target.value })}/></div>
        <button type="button" className="ps-add-slide ps-header-add-slide" onClick={studio.addSlide} disabled={outline.slides.length >= 20}><Plus size={16}/> Add slide</button>
        <button type="button" className="ps-primary-button ps-export-button" disabled={studio.status !== "idle"} onClick={studio.exportPptx}>
          {studio.status === "exporting" ? <LoaderCircle size={17} className="ps-spin"/> : <Download size={17}/>}
          {studio.status === "exporting" ? "Exporting…" : "Export PPTX"}
        </button>
      </div>
      <div className="ps-workspace-body">
        <nav className="ps-slide-rail" aria-label="Presentation slides">
          <div className="ps-rail-heading"><span>SLIDES</span><span>{outline.slides.length}</span></div>
          <SlideRailList studio={studio}/>
          <button type="button" className="ps-add-slide ps-rail-add-slide" onClick={studio.addSlide} disabled={outline.slides.length >= 20}><Plus size={16}/> Add slide</button>
        </nav>
        <div className="ps-preview-stage">
          <div className="ps-preview-toolbar"><span>LIVE PREVIEW</span><span>16:9 · Widescreen</span></div>
          <div className="ps-history-toolbar" role="group" aria-label="Slide editing history">
            <button type="button" onClick={studio.undo} disabled={!studio.canUndo || studio.status !== "idle"} title="Undo last edit (⌘/Ctrl + Z)">
              <Undo2 size={16} aria-hidden="true" /> Undo
            </button>
            <button type="button" onClick={studio.redo} disabled={!studio.canRedo || studio.status !== "idle"} title="Redo last edit (⌘/Ctrl + Shift + Z)">
              <Redo2 size={16} aria-hidden="true" /> Redo
            </button>
            <button type="button" className="ps-restore-original" onClick={studio.restoreOriginal} disabled={!studio.canRestoreOriginal || studio.status !== "idle"} title="Restore the generated presentation">
              <RotateCcw size={15} aria-hidden="true" /> Restore original
            </button>
          </div>
          {(studio.status === "visualizing" || studio.visualNotice) && (
            <div className="ps-visual-notice" role="status" aria-live="polite">
              <span>{studio.visualNotice || "Generating visuals…"}</span>
              {studio.status === "visualizing" && <button type="button" onClick={studio.cancelArtwork}>Cancel artwork</button>}
            </div>
          )}
          <DeckPreview outline={outline} slide={slide} index={studio.selectedSlide}/>
          <div className="ps-preview-notice">Preview is indicative. Final typography and spacing are rendered in PowerPoint.</div>
          {outline.sources.length > 0 && <div className="ps-citation-list">Sources: {outline.sources.map((source) => source.name).join(" · ")}</div>}
        </div>
        <SlideEditor studio={studio} slide={slide}/>
      </div>
    </div>
  );
}

export function PresentationStudio() {
  const app = useApp();
  const studio = app.presentationStudio;
  return (
    <div className="ps-root">
      {studio.screen === "editor" && studio.outline
        ? <Workspace studio={studio}/>
        : studio.screen === "setup"
          ? <Configuration studio={studio} app={app}/>
          : <StudioHome studio={studio}/>}
      {studio.error && <div className="ps-error" role="alert"><span>{studio.error}</span><button type="button" aria-label="Dismiss error" onClick={() => studio.setError("")}><X size={16}/></button></div>}
    </div>
  );
}
