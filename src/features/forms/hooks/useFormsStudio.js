import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { listForms, removeForm, storeForm } from '../storage/formLibrary.js';
import { emptyFormHistory, formHistoryReducer, changeQuestion, insertQuestion, removeQuestion, moveQuestion } from '../utils/formHistory.js';
import { selectionAfterMove } from '../../studio/utils/itemOrder.js';
import { makeBlankForm, validateForm, FORM_LIMITS } from '../../../../shared/forms/formSchema.js';

async function jsonResponse(response) {
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || `Request failed (${response.status}).`);
  return payload;
}
const pause = (ms, signal) => new Promise((resolve, reject) => {
  if (signal.aborted) return reject(new Error('Cancelled'));
  const done = () => { signal.removeEventListener('abort', cancelled); resolve(); };
  const timer = setTimeout(done, ms);
  const cancelled = () => { clearTimeout(timer); signal.removeEventListener('abort', cancelled); reject(new Error('Cancelled')); };
  signal.addEventListener('abort', cancelled, { once: true });
});

export function useFormsStudio() {
  const [screen, setScreen] = useState('home');
  const [prompt, setPrompt] = useState('');
  const [kind, setKind] = useState('survey');
  const [questionCount, setQuestionCount] = useState(10);
  const [language, setLanguage] = useState('auto');
  const [history, dispatch] = useReducer(formHistoryReducer, emptyFormHistory);
  const [library, setLibrary] = useState([]);
  const [loadingLibrary, setLoadingLibrary] = useState(true);
  const [saveStatus, setSaveStatus] = useState('saved');
  const [status, setStatus] = useState('idle');
  const [generationStage, setGenerationStage] = useState('');
  const [error, setError] = useState('');
  const [activeId, setActiveId] = useState(null);
  const [createdAt, setCreatedAt] = useState(null);
  const [revision, setRevision] = useState(0);
  const recordRef = useRef(null);
  const jobRef = useRef(null);

  useEffect(() => {
    let mounted = true;
    listForms().then((entries) => { if (mounted) setLibrary(entries); })
      .catch(() => { if (mounted) setError('Form history is unavailable in this browser. Check browser storage permissions.'); })
      .finally(() => { if (mounted) setLoadingLibrary(false); });
    return () => { mounted = false; };
  }, []);

  const form = history.present;
  recordRef.current = activeId && form ? { id: activeId, form, original: history.original, createdAt: createdAt || Date.now() } : null;

  const saveRecord = useCallback(async (record) => {
    if (!record) return;
    const entry = { ...record, updatedAt: Date.now() };
    try {
      await storeForm(entry);
      setLibrary((items) => [entry, ...items.filter((item) => item.id !== entry.id)].sort((a, b) => b.updatedAt - a.updatedAt));
      if (recordRef.current?.id === entry.id) setSaveStatus('saved');
    } catch {
      if (recordRef.current?.id === entry.id) setSaveStatus('error');
      setError('The form could not be saved locally. Check browser storage permissions.');
    }
  }, []);

  useEffect(() => {
    if (!activeId || !form) return;
    setSaveStatus('saving');
    const timeout = setTimeout(() => void saveRecord({ id: activeId, form, createdAt }), 400);
    return () => clearTimeout(timeout);
  }, [activeId, createdAt, form, saveRecord]);

  const cancelGeneration = useCallback(() => {
    const active = jobRef.current;
    if (!active) return;
    active.abort.abort();
    if (active.id) void fetch(`/api/forms/generate/${encodeURIComponent(active.id)}`, { method: 'DELETE', credentials: 'same-origin' }).catch(() => {});
    jobRef.current = null;
    setStatus('idle');
    setGenerationStage('');
  }, []);

  const goHome = useCallback(() => {
    cancelGeneration();
    if (recordRef.current) void saveRecord(recordRef.current);
    recordRef.current = null;
    dispatch({ type: 'clear' });
    setActiveId(null);
    setScreen('home');
    setError('');
    setSaveStatus('saved');
  }, [cancelGeneration, saveRecord]);

  const beginNew = useCallback(() => { goHome(); setScreen('setup'); }, [goHome]);
  const openForm = useCallback((record) => {
    if (recordRef.current) void saveRecord(recordRef.current);
    if (!record?.form) return;
    dispatch({ type: 'load', form: record.form, original: record.original || record.form });
    setActiveId(record.id);
    setCreatedAt(record.createdAt);
    setSaveStatus('saved');
    setScreen('editor');
    setError('');
  }, [saveRecord]);
  const createBlank = useCallback(() => {
    const next = makeBlankForm(kind, language);
    dispatch({ type: 'load', form: next });
    setActiveId(crypto.randomUUID());
    setCreatedAt(Date.now());
    setScreen('editor');
    setError('');
  }, [kind, language]);

  const generate = useCallback(async () => {
    const n = Number(questionCount);
    if (!prompt.trim()) return setError('Describe the form you would like to create.');
    if (!Number.isInteger(n) || n < FORM_LIMITS.minQuestions || n > FORM_LIMITS.maxQuestions) return setError(`Choose ${FORM_LIMITS.minQuestions}–${FORM_LIMITS.maxQuestions} questions.`);
    if (status !== 'idle') return;
    setError('');
    setStatus('generating');
    setGenerationStage('Starting generation…');
    const active = { id: null, abort: new AbortController() };
    jobRef.current = active;
    try {
      const started = await jsonResponse(await fetch('/api/forms/generate', {
        method: 'POST', credentials: 'same-origin', signal: active.abort.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt, kind, language, questionCount: n }),
      }));
      active.id = started.jobId;
      let result = started;
      while (result.status === 'running') {
        await pause(1350, active.abort.signal);
        result = await jsonResponse(await fetch(`/api/forms/generate/${encodeURIComponent(active.id)}`, { credentials: 'same-origin', cache: 'no-store', signal: active.abort.signal }));
        if (result.stage) setGenerationStage(result.stage);
      }
      if (result.status !== 'completed' || !result.form) throw new Error(result.error || 'Form generation was not completed.');
      const nextForm = validateForm(result.form);
      dispatch({ type: 'load', form: nextForm });
      setActiveId(crypto.randomUUID());
      setCreatedAt(Date.now());
      setScreen('editor');
      setRevision((value) => value + 1);
    } catch (problem) {
      if (!active.abort.signal.aborted) setError(problem.message || 'Unable to generate form.');
    } finally {
      if (jobRef.current === active) jobRef.current = null;
      setStatus('idle');
      setGenerationStage('');
    }
  }, [prompt, kind, language, questionCount, status]);

  const deleteSaved = useCallback(async (record) => {
    if (!window.confirm(`Delete “${record.form.title}” from this browser?`)) return;
    try { await removeForm(record.id); setLibrary((items) => items.filter((item) => item.id !== record.id)); }
    catch { setError('Unable to delete this form.'); }
  }, []);

  const edit = useCallback((next, selected, mergeKey = null) => {
    if (!next) return;
    dispatch({ type: 'edit', form: next, selected, mergeKey, at: Date.now() });
  }, []);
  const updateForm = useCallback((patch) => { if (form) edit({ ...form, ...patch }, undefined, `form:${Object.keys(patch)[0]}`); }, [form, edit]);
  const updateQuestion = useCallback((index, patch) => { if (form) edit(changeQuestion(form, index, patch), undefined, `question:${index}:${Object.keys(patch)[0]}`); }, [form, edit]);
  const addQuestion = useCallback((type = 'single') => {
    if (form && form.questions.length < FORM_LIMITS.maxQuestions) edit(insertQuestion(form, form.questions.length - 1, type), form.questions.length);
  }, [form, edit]);
  const deleteQuestion = useCallback((index) => {
    if (!form?.questions[index]) return;
    const selected = history.selected > index ? history.selected - 1
      : history.selected === index ? Math.min(index, form.questions.length - 2) : history.selected;
    edit(removeQuestion(form, index), Math.max(0, selected));
  }, [form, history.selected, edit]);
  const reorderQuestion = useCallback((from, to) => {
    if (form && from !== to) edit(moveQuestion(form, from, to), selectionAfterMove(history.selected, from, to));
  }, [form, history.selected, edit]);


  const canUndo = history.past.length > 0;
  const canRedo = history.future.length > 0;
  const canRestoreOriginal = Boolean(form && history.original && JSON.stringify(form) !== JSON.stringify(history.original));
  const restoreOriginal = useCallback(() => {
    if (canRestoreOriginal && window.confirm('Restore the original form? You can undo this action.')) {
      dispatch({ type: 'restore' });
    }
  }, [canRestoreOriginal]);

  useEffect(() => {
    if (screen !== 'editor') return;
    const handleHistoryKeys = (event) => {
      const target = event.target;
      if (target instanceof Element && target.closest('input,textarea,select,[contenteditable]')) return;
      if (!(event.metaKey || event.ctrlKey) || event.altKey) return;
      const key = event.key.toLowerCase();
      if (key === 'z' && event.shiftKey && canRedo) {
        event.preventDefault();
        dispatch({ type: 'redo' });
      } else if (key === 'z' && !event.shiftKey && canUndo) {
        event.preventDefault();
        dispatch({ type: 'undo' });
      } else if (key === 'y' && !event.shiftKey && canRedo) {
        event.preventDefault();
        dispatch({ type: 'redo' });
      }
    };
    window.addEventListener('keydown', handleHistoryKeys);
    return () => window.removeEventListener('keydown', handleHistoryKeys);
  }, [screen, canUndo, canRedo]);


  return {
    screen, prompt, setPrompt, kind, setKind, questionCount, setQuestionCount, language, setLanguage,
    form, history, selected: history.selected, select: (index) => dispatch({ type: 'select', index }),
    undo: () => dispatch({ type: 'undo' }), redo: () => dispatch({ type: 'redo' }),
    canUndo, canRedo, canRestoreOriginal, restoreOriginal,
    library, loadingLibrary, saveStatus, status, generationStage, error, setError, revision,
    goHome, beginNew, openForm, createBlank, generate, cancelGeneration, deleteSaved,
    updateForm, updateQuestion, addQuestion, deleteQuestion, reorderQuestion,
  };
}
