import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { listPresentations, removePresentation, storePresentation } from "../storage/presentationLibrary.js";
import { emptyPresentationHistory, presentationHistoryReducer } from "../utils/presentationHistory.js";
import { artworkTargets, artworkPrompt, artworkForRightPanel } from "../utils/visualPrompts.js";

const ACCEPTED = new Set(["pdf", "docx", "txt", "md"]);
const MIME = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};
const MAX_FILE = 7 * 1024 * 1024;
const MAX_TOTAL_FILES = 15 * 1024 * 1024;

function asDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error(`Could not read ${file.name}.`));
    reader.readAsDataURL(file);
  });
}

async function prepareFile(file) {
  const extension = file.name.split(".").pop()?.toLowerCase() || "";
  if (!ACCEPTED.has(extension)) throw new Error(`${file.name}: supported formats are PDF, DOCX, TXT and MD.`);
  if (file.size > MAX_FILE) throw new Error(`${file.name} is larger than 7 MB.`);
  const name = file.name.slice(0, 150);
  const id = crypto.randomUUID();
  if (extension === "txt" || extension === "md") {
    return { id, name, kind: "text", text: await file.text(), size: file.size };
  }
  const value = await asDataUrl(file);
  const comma = value.indexOf(",");
  if (comma < 0) throw new Error(`${name}: invalid file content.`);
  return { id, name, kind: extension, data: `data:${MIME[extension]};base64,${value.slice(comma + 1)}`, size: file.size };
}

async function readJson(response) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Request failed (${response.status}).`);
  return data;
}

export function usePresentationStudio() {
  const [screen, setScreen] = useState("home");
  const [topic, setTopic] = useState("");
  const [slideCount, setSlideCount] = useState(10);
  const [style, setStyle] = useState("minimal");
  const [language, setLanguage] = useState("auto");
  const [visualDensity, setVisualDensity] = useState("balanced");
  const [imageMode, setImageMode] = useState("cover");
  const [visualNotice, setVisualNotice] = useState("");
  const [documents, setDocuments] = useState([]);
  const [history, dispatchHistory] = useReducer(presentationHistoryReducer, emptyPresentationHistory);
  const outline = history.present;
  const originalOutline = history.original;
  const selectedSlide = history.selected;
  const canUndo = history.past.length > 0;
  const canRedo = history.future.length > 0;
  const canRestoreOriginal = Boolean(originalOutline && originalOutline !== outline);
  const setSelectedSlide = useCallback((index) => dispatchHistory({ type: "select", index }), []);
  const [outlineRevision, setOutlineRevision] = useState(0);
  const [status, setStatus] = useState("idle");
  const [generationStage, setGenerationStage] = useState("");
  const [error, setError] = useState("");
  const [library, setLibrary] = useState([]);
  const [libraryLoading, setLibraryLoading] = useState(true);
  const [libraryError, setLibraryError] = useState("");
  const [activeDeckId, setActiveDeckId] = useState(null);
  const [createdAt, setCreatedAt] = useState(null);
  const [saveState, setSaveState] = useState("saved");
  const currentDeck = useRef(null);
  const generationRef = useRef(null);
  const visualAbortRef = useRef(null);

  useEffect(() => {
    let alive = true;
    listPresentations().then((entries) => {
      if (alive) setLibrary(entries);
    }).catch(() => {
      if (alive) setLibraryError("Local history is unavailable. Export your presentation to keep a copy.");
    }).finally(() => { if (alive) setLibraryLoading(false); });
    return () => { alive = false; };
  }, []);

  // A deck is a lightweight, editable outline. Do not store original document
  // contents or base64 attachments in browser history.
  currentDeck.current = activeDeckId && outline
    ? { id: activeDeckId, outline, originalOutline, createdAt: createdAt || Date.now() }
    : null;

  const persistDeck = useCallback(async (deck) => {
    if (!deck) return;
    const entry = { ...deck, updatedAt: Date.now() };
    try {
      await storePresentation(entry);
      setLibrary((items) => [entry, ...items.filter((item) => item.id !== entry.id)]
        .sort((a, b) => b.updatedAt - a.updatedAt));
      if (currentDeck.current?.id === entry.id) setSaveState("saved");
      setLibraryError("");
    } catch {
      if (currentDeck.current?.id === entry.id) setSaveState("error");
      setLibraryError("Could not save presentation history. Export your PPTX to keep a copy.");
    }
  }, []);

  useEffect(() => {
    if (!activeDeckId || !outline) return;
    setSaveState("saving");
    const timer = setTimeout(() => void persistDeck({ id: activeDeckId, outline, originalOutline, createdAt }), 350);
    return () => clearTimeout(timer);
  }, [activeDeckId, createdAt, outline, originalOutline, persistDeck]);

  const goHome = useCallback(() => {
    visualAbortRef.current?.abort();
    visualAbortRef.current = null;
    setVisualNotice("");
    const deck = currentDeck.current;
    if (deck) void persistDeck(deck);
    const task = generationRef.current;
    if (task) {
      task.cancelled = true;
      task.pollAbort?.abort();
      if (task.jobId) void fetch(`/api/presentations/outline/${encodeURIComponent(task.jobId)}`, {
        method: "DELETE", credentials: "same-origin",
      }).catch(() => {});
    }
    currentDeck.current = null;
    dispatchHistory({ type: "clear" });
    setScreen("home");
    setActiveDeckId(null);
    setCreatedAt(null);
    setSelectedSlide(0);
    setTopic("");
    setDocuments([]);
    setError("");
    setSaveState("saved");
  }, [persistDeck]);

  const openDeck = useCallback((entry) => {
    visualAbortRef.current?.abort();
    visualAbortRef.current = null;
    setVisualNotice("");
    if (!entry?.outline?.slides?.length) return;
    if (currentDeck.current) void persistDeck(currentDeck.current);
    dispatchHistory({ type: "load", outline: entry.outline, original: entry.originalOutline || entry.outline });
    setScreen("editor");
    setActiveDeckId(entry.id);
    setCreatedAt(entry.createdAt);
    setSelectedSlide(0);
    setError("");
    setSaveState("saved");
  }, [persistDeck]);

  const newPresentation = useCallback(() => {
    goHome();
    setScreen("setup");
  }, [goHome]);

  const deleteDeck = useCallback(async (id) => {
    const entry = library.find((item) => item.id === id);
    if (!entry || !window.confirm(`Delete "${entry.outline.title || "Untitled presentation"}" from this device?`)) return;
    try {
      await removePresentation(id);
      setLibrary((items) => items.filter((item) => item.id !== id));
      setLibraryError("");
    } catch {
      setLibraryError("Could not delete this presentation from local history.");
    }
  }, [library]);

  const addFiles = useCallback(async (files) => {
    try {
      setError("");
      const chosen = Array.from(files || []);
      if (documents.length + chosen.length > 3) throw new Error("You can add up to three source documents.");
      if (documents.reduce((sum, item) => sum + Number(item.size || 0), 0) + chosen.reduce((sum, item) => sum + item.size, 0) > MAX_TOTAL_FILES) throw new Error("Combined sources must be under 15 MB.");
      const prepared = await Promise.all(chosen.map(prepareFile));
      setDocuments((current) => [...current, ...prepared].slice(0, 3));
    } catch (problem) { setError(problem.message); }
  }, [documents]);

  const importChatDocuments = useCallback((activeDocuments) => {
    const supported = (activeDocuments || []).filter((doc) => doc.kind === "pdf" || doc.kind === "text");
    const ids = new Set(documents.map((doc) => doc.id));
    const merged = [...documents, ...supported.filter((doc) => !ids.has(doc.id))].slice(0, 3);
    if (merged.reduce((sum, doc) => sum + Number(doc.size || 0), 0) > MAX_TOTAL_FILES) {
      setError("Combined sources must be under 15 MB.");
      return;
    }
    setDocuments(merged);
    setError("");
  }, [documents]);

  const cancelRemoteJob = useCallback(async (jobId) => {
    try {
      await fetch(`/api/presentations/outline/${encodeURIComponent(jobId)}`, {
        method: "DELETE", credentials: "same-origin",
      });
    } catch {
      // Server-side job still has its own finite deadline and cleanup.
    }
  }, []);

  const createArtwork = useCallback(async (readyOutline, deckId, job) => {
    const targets = artworkTargets(readyOutline, imageMode);
    if (!targets.length) return;
    const abort = new AbortController();
    visualAbortRef.current = abort;
    setStatus("visualizing");
    setVisualNotice(`Generating visuals 0/${targets.length}…`);
    let completed = 0;
    let totalBytes = 0;
    try {
      for (const index of targets) {
        if (abort.signal.aborted || job.cancelled) break;
        const slide = readyOutline.slides[index];
        const response = await fetch("/api/images/generate", {
          method: "POST", credentials: "same-origin", signal: abort.signal,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ prompt: artworkPrompt(readyOutline, slide), aspectRatio: "16:9" }),
        });
        const result = await readJson(response);
        const dataUrl = typeof result.dataUrl === "string" ? result.dataUrl : "";
        // Enforce the same upper bound as the server and the IndexedDB draft.
        if (!/^data:image\/(?:jpeg|png);base64,[A-Za-z0-9+/]+={0,2}$/.test(dataUrl) || dataUrl.length > 2_500_000) {
          throw new Error("The image provider returned an unsupported or oversized image.");
        }
        if (totalBytes + dataUrl.length > 5_500_000) throw new Error("The generated images exceed the safe presentation size limit.");
        totalBytes += dataUrl.length;
        if (abort.signal.aborted || job.cancelled) break;
        if (currentDeck.current?.id !== deckId) break;
        dispatchHistory({ type: "artwork", slideId: slide.id, artwork: dataUrl });
        completed += 1;
        setVisualNotice(`Generated visuals ${completed}/${targets.length}`);
      }
      if (!abort.signal.aborted && completed === targets.length) setVisualNotice("");
    } catch (problem) {
      if (!abort.signal.aborted) {
        setVisualNotice(`Visuals: ${completed}/${targets.length} generated. ${problem.message || "Image generation unavailable."} Your slides remain editable and can still be exported.`);
      }
    } finally {
      if (visualAbortRef.current === abort) {
        visualAbortRef.current = null;
        setStatus((state) => state === "visualizing" ? "idle" : state);
      }
    }
  }, [imageMode]);

  const cancelArtwork = useCallback(() => {
    visualAbortRef.current?.abort();
    visualAbortRef.current = null;
    setVisualNotice("Artwork generation cancelled. You can still export the presentation.");
    setStatus("idle");
  }, []);

  const generateOutline = useCallback(async () => {
    if (status !== "idle" || generationRef.current) return;
    const task = { cancelled: false, jobId: null, pollAbort: null };
    generationRef.current = task;
    setStatus("generating");
    setGenerationStage("Starting generation…");
    setError("");
    try {
      const response = await fetch("/api/presentations/outline", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ topic, slideCount, style, language, visualDensity, imageMode, documents }),
      });
      const started = await readJson(response);
      if (!started.jobId) throw new Error("Server did not return a presentation job ID.");
      task.jobId = started.jobId;
      if (task.cancelled) { await cancelRemoteJob(task.jobId); return; }
      setGenerationStage(started.stage || "Preparing AI outline…");

      // Short polling requests avoid idle HTTP/reverse-proxy timeouts.
      // The server owns cancellation, quotas and the hard generation deadline.
      while (!task.cancelled) {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        if (task.cancelled) break;
        const abort = new AbortController();
        task.pollAbort = abort;
        const poll = await fetch(`/api/presentations/outline/${encodeURIComponent(task.jobId)}`, {
          credentials: "same-origin", signal: abort.signal,
          cache: "no-store",
        });
        const latest = await readJson(poll);
        task.pollAbort = null;
        if (task.cancelled) break;
        if (latest.status === "running") {
          setGenerationStage(latest.stage || "Generating outline…");
          continue;
        }
        if (latest.status === "completed") {
          if (!latest.outline) throw new Error("The completed job did not include an outline.");
          const newId = crypto.randomUUID();
          const now = Date.now();
          setActiveDeckId(newId);
          setCreatedAt(now);
          const prepared = { ...latest.outline, visualDensity, imageMode };
          dispatchHistory({ type: "load", outline: prepared });
          setScreen("editor");
          setOutlineRevision((revision) => revision + 1);
          setSelectedSlide(0);
          if (imageMode !== "none") await createArtwork(prepared, newId, task);
          return;
        }
        if (latest.status === "failed") throw new Error(latest.error || "AI could not generate the outline.");
        if (latest.status === "cancelled") return;
        throw new Error("The presentation server returned an unknown job status.");
      }
    } catch (problem) {
      if (!task.cancelled) {
        setError(problem.message || "Could not generate the outline.");
        if (task.jobId) await cancelRemoteJob(task.jobId);
      }
    } finally {
      if (generationRef.current === task) {
        generationRef.current = null;
        setGenerationStage("");
        setStatus("idle");
      }
    }
  }, [cancelRemoteJob, createArtwork, documents, imageMode, language, slideCount, status, style, topic, visualDensity]);

  const cancelGeneration = useCallback(() => {
    if (visualAbortRef.current) { cancelArtwork(); return; }
    const task = generationRef.current;
    if (!task) return;
    task.cancelled = true;
    task.pollAbort?.abort();
    if (task.jobId) void cancelRemoteJob(task.jobId);
    setGenerationStage("");
    // Keep the in-flight task reference until it has finished cancellation;
    // the next Generate click cannot start a competing job prematurely.
  }, [cancelArtwork, cancelRemoteJob]);

  const updateSlide = useCallback((index, patch) => {
    const slideId = outline?.slides[index]?.id;
    const key = slideId && Object.keys(patch).length === 1
      ? `slide:${slideId}:${Object.keys(patch)[0]}` : null;
    dispatchHistory({ type: "edit-slide", index, patch, key, at: Date.now() });
  }, [outline]);
  const updateDeck = useCallback((patch) => {
    const key = Object.keys(patch).length === 1 ? `deck:${Object.keys(patch)[0]}` : null;
    dispatchHistory({ type: "edit-deck", patch, key, at: Date.now() });
  }, []);

  const reorderSlide = useCallback((fromIndex, toIndex) => {
    dispatchHistory({ type: "move", from: fromIndex, to: toIndex });
  }, []);
  const deleteSlide = useCallback((index) => dispatchHistory({ type: "delete", index }), []);
  const addSlide = useCallback(() => {
    dispatchHistory({ type: "add", slide: {
      id: crypto.randomUUID(), layout: "bullets", title: "New slide",
      subtitle: "", points: ["Add your first key point"], citations: [],
    } });
  }, []);

  const undo = useCallback(() => {
    if (status === "idle") dispatchHistory({ type: "undo" });
  }, [status]);
  const redo = useCallback(() => {
    if (status === "idle") dispatchHistory({ type: "redo" });
  }, [status]);
  const restoreOriginal = useCallback(() => {
    if (status !== "idle" || !canRestoreOriginal) return;
    if (window.confirm("Restore the original AI-generated presentation? Your current edits can be recovered with Undo.")) {
      dispatchHistory({ type: "restore" });
    }
  }, [status, canRestoreOriginal]);

  useEffect(() => {
    if (screen !== "editor") return;
    function handleHistoryKeys(event) {
      const target = event.target;
      // Let ordinary form fields use their native text-editing undo stack.
      if (target instanceof Element && target.closest("input,textarea,select,[contenteditable]")) return;
      if (!(event.metaKey || event.ctrlKey) || event.altKey) return;
      const key = event.key.toLowerCase();
      if (key === "z" && event.shiftKey && canRedo && status === "idle") {
        event.preventDefault();
        dispatchHistory({ type: "redo" });
      } else if (key === "z" && !event.shiftKey && canUndo && status === "idle") {
        event.preventDefault();
        dispatchHistory({ type: "undo" });
      } else if (key === "y" && !event.shiftKey && canRedo && status === "idle") {
        event.preventDefault();
        dispatchHistory({ type: "redo" });
      }
    }
    window.addEventListener("keydown", handleHistoryKeys);
    return () => window.removeEventListener("keydown", handleHistoryKeys);
  }, [screen, status, canUndo, canRedo]);

  const exportPptx = useCallback(async () => {
    if (!outline || status !== "idle") return;
    setError("");
    setStatus("exporting");
    try {
      const exportSlides = await Promise.all(outline.slides.map(async (slide) => (
        slide.artwork && (slide.layout === "cover" || slide.layout === "section")
          ? { ...slide, artwork: await artworkForRightPanel(slide.artwork) }
          : slide
      )));
      const response = await fetch("/api/presentations/export", {
        method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...outline, slides: exportSlides }),
      });
      if (!response.ok) { await readJson(response); return; }
      const blob = await response.blob();
      const filenameHeader = response.headers.get("Content-Disposition") || "";
      const filename = filenameHeader.match(/filename="([^"]+\.pptx)"/)?.[1] || "Codarox-Presentation.pptx";
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (problem) { setError(problem.message || "Export failed."); }
    finally { setStatus("idle"); }
  }, [outline, status]);

  return {
    screen, topic, setTopic, slideCount, setSlideCount, style, setStyle, language, setLanguage,
    visualDensity, setVisualDensity, imageMode, setImageMode, visualNotice, cancelArtwork,
    documents, setDocuments, outline, outlineRevision, selectedSlide, setSelectedSlide, status, generationStage, error, setError,
    addFiles, importChatDocuments, generateOutline, cancelGeneration,
    library, libraryLoading, libraryError, activeDeckId, saveState, goHome, newPresentation, openDeck, deleteDeck,
    updateSlide, updateDeck, reorderSlide, deleteSlide, addSlide, exportPptx,
    canUndo, canRedo, canRestoreOriginal, undo, redo, restoreOriginal,
  };
}
