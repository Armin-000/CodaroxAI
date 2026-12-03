import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CheckCircle2, FileText, LoaderCircle, Trash2, UploadCloud, X } from "lucide-react";
import { formatFileSize } from "../../../lib/format.js";

const FOCUSABLE = 'button:not(:disabled), input:not(:disabled), [href], [tabindex]:not([tabindex="-1"])';

function fileBadge(name) {
  const extension = String(name || "").split(".").pop()?.toUpperCase() || "FILE";
  return extension.length <= 4 ? extension : "FILE";
}

/**
 * Shared, accessible file picker for Chat and Presentation Studio.
 * Uploading/reading and validation are owned by the existing feature hooks;
 * this component never simulates progress or invents a completed transfer.
 */
export function UploadFilesDialog({ inline = false, files = [], onFilesChange, onFileRemove, onClose, accept, helpText, limitText, title = "Upload files", error = "" }) {
  const labelId = useId();
  const inputRef = useRef(null);
  const dialogRef = useRef(null);
  const previousFocusRef = useRef(null);
  const dragDepthRef = useRef(0);
  const [isDragging, setIsDragging] = useState(false);
  const [isPreparing, setIsPreparing] = useState(false);
  const [localError, setLocalError] = useState("");
  const onCloseRef = useRef(onClose);
  const preparingRef = useRef(isPreparing);
  onCloseRef.current = onClose;
  preparingRef.current = isPreparing;

  useEffect(() => {
    if (inline) return undefined;
    previousFocusRef.current = document.activeElement;
    dialogRef.current?.querySelector(".uf-close")?.focus();
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        if (!preparingRef.current) onCloseRef.current();
        return;
      }
      if (event.key !== "Tab" || !dialogRef.current) return;
      const candidates = [...dialogRef.current.querySelectorAll(FOCUSABLE)]
        .filter((element) => element.getAttribute("tabindex") !== "-1" && element.getClientRects().length > 0);
      if (!candidates.length) return;
      const first = candidates[0];
      const last = candidates[candidates.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = originalOverflow;
      previousFocusRef.current?.focus?.();
    };
  }, [inline]);

  async function addFiles(fileList) {
    const chosen = Array.from(fileList || []);
    if (!chosen.length || isPreparing) return;
    setLocalError("");
    setIsPreparing(true);
    try {
      await onFilesChange(chosen);
    } catch (problem) {
      setLocalError(problem?.message || "Could not prepare the selected files.");
    } finally {
      setIsPreparing(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  function onDragEnter(event) {
    event.preventDefault();
    dragDepthRef.current += 1;
    setIsDragging(true);
  }
  function onDragLeave(event) {
    event.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setIsDragging(false);
  }
  function onDrop(event) {
    event.preventDefault();
    dragDepthRef.current = 0;
    setIsDragging(false);
    void addFiles(event.dataTransfer.files);
  }

  const content = (
    <div className={inline ? "uf-inline" : "uf-overlay"}
      onPointerDown={inline ? undefined : (event) => { if (event.target === event.currentTarget && !isPreparing) onClose(); }}>
      <section className="uf-dialog" role={inline ? "group" : "dialog"} aria-modal={inline ? undefined : true} aria-labelledby={labelId} ref={dialogRef}>
        <header className="uf-header">
          <span className="uf-header-icon"><UploadCloud size={24} aria-hidden="true" /></span>
          <div className="uf-header-text"><h2 id={labelId}>{title}</h2><p>Select files or drag and drop them below.</p></div>
          {!inline && <button className="uf-icon-button uf-close" type="button" onClick={onClose} disabled={isPreparing} aria-label="Close upload window"><X size={21}/></button>}
        </header>
        <div className="uf-main">
          <div className={`uf-dropzone ${isDragging ? "uf-dropzone-active" : ""}`}
            onDragEnter={onDragEnter} onDragLeave={onDragLeave} onDragOver={(event) => event.preventDefault()} onDrop={onDrop}>
            <UploadCloud className="uf-drop-icon" size={38} aria-hidden="true" />
            <strong>Choose files or drag &amp; drop them here.</strong>
            <p>{helpText}</p>
            <input ref={inputRef} className="uf-hidden-input" type="file" multiple accept={accept}
              onChange={(event) => void addFiles(event.target.files)} tabIndex={-1} aria-label="Choose files" />
            <button type="button" className="uf-browse" disabled={isPreparing} onClick={() => inputRef.current?.click()}>Browse files</button>
          </div>
          {limitText && <p className="uf-limit">{limitText}</p>}
          {(localError || error) && <p role="alert" className="uf-error">{localError || error}</p>}
        </div>
        {(files.length > 0 || isPreparing) && (
          <div className="uf-file-list" aria-label="Selected files">
            {files.map((file) => (
              <div className="uf-file" key={file.id}>
                <span className="uf-file-type" aria-hidden="true">{fileBadge(file.name)}</span>
                <div className="uf-file-description">
                  <strong title={file.name}>{file.name}</strong>
                  <span>{formatFileSize(file.size || 0)} <span aria-hidden="true">·</span> <span className="uf-ready">Ready</span></span>
                </div>
                <CheckCircle2 className="uf-ready-icon" size={20} aria-label="Ready" />
                <button type="button" className="uf-icon-button uf-delete" onClick={() => onFileRemove(file.id)} disabled={isPreparing} aria-label={`Remove ${file.name}`} title="Remove file"><Trash2 size={19}/></button>
              </div>
            ))}
            {isPreparing && <div className="uf-processing" role="status"><LoaderCircle size={18} aria-hidden="true" /> Preparing selected files…</div>}
          </div>
        )}
      </section>
    </div>
  );
  return inline ? content : createPortal(content, document.body);
}
