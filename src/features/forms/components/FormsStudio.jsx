import { useEffect, useState } from 'react';
import {
  ArrowLeft, ClipboardList, Clock3,
  ListChecks, LoaderCircle, Plus, Printer, Redo2, RotateCcw,
  Sparkles, Trash2, Undo2, X,
} from 'lucide-react';
import { useApp } from '../../../app/AppContext.jsx';
import { StudioRailList } from '../../studio/components/StudioRailList.jsx';
import { Switch } from '../../../components/ui/switch.jsx';
import { FORM_LIMITS, QUESTION_TYPES } from '../../../../shared/forms/formSchema.js';

const FORM_OPTIONS = [
  { id: 'survey', title: 'Survey', detail: 'Opinions and preferences' },
  { id: 'quiz', title: 'Quiz', detail: 'Questions with answer keys' },
  { id: 'feedback', title: 'Feedback', detail: 'Reviews and experiences' },
  { id: 'registration', title: 'Registration', detail: 'Signup and information' },
];
const QUESTION_NAMES = {
  single: 'Single choice', multiple: 'Multiple choice', short: 'Short answer',
  paragraph: 'Long answer', rating: '1–5 rating', dropdown: 'Dropdown', date: 'Date',
};
const hasOptions = (type) => ['single', 'multiple', 'dropdown'].includes(type);
const today = (timestamp) => new Date(timestamp).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
const pad = (index) => String(index + 1).padStart(2, '0');

function Alert({ message, dismiss }) {
  return message ? <div className="fs-alert" role="alert"><span>{message}</span><button type="button" aria-label="Dismiss error" onClick={dismiss}><X size={15} /></button></div> : null;
}

function Home({ studio }) {
  return <div className="fs-scroll-page"><div className="fs-home-inner">
    <header className="fs-home-heading"><div>
      <div className="fs-overline"><ClipboardList size={15}/> YOUR WORKSPACE</div>
      <h1>Forms Studio</h1><p>Create surveys, quizzes and forms with AI.</p>
    </div><div className="fs-home-actions"><button type="button" className="fs-primary" onClick={studio.beginNew}><Plus size={17}/> New form</button></div></header>
    <section aria-label="Saved forms" className="fs-home-library">
      <div className="fs-library-heading"><div><h2>Your forms</h2><p>Saved in this browser, separate from conversations.</p></div><span>{studio.library.length} saved</span></div>
      {studio.loadingLibrary ? <p className="fs-muted">Loading forms…</p> : studio.library.length === 0 ?
        <div className="fs-empty"><ClipboardList size={28}/><strong>No forms yet</strong><p>Start with AI or build an empty form.</p><button type="button" onClick={studio.beginNew}>Create your first form</button></div>
        : <div className="fs-gallery">{studio.library.map((record) => <article className="fs-gallery-card" key={record.id}>
          <button className="fs-gallery-open" type="button" onClick={() => studio.openForm(record)} aria-label={`Open ${record.form.title}`}>
            <div className="fs-card-cover"><div className="fs-card-glyph"><ClipboardList size={21}/></div><span>{record.form.kind.toUpperCase()}</span>
              <strong>{record.form.title}</strong><small>{record.form.description || 'Editable form draft'}</small></div>
            <div className="fs-card-details"><strong>{record.form.title}</strong><span>{record.form.questions.length} questions · {record.form.kind}</span><small><Clock3 size={12}/> Updated {today(record.updatedAt)}</small></div>
          </button>
          <button className="fs-card-delete" type="button" aria-label={`Delete ${record.form.title}`} title="Delete form" onClick={() => studio.deleteSaved(record)}><Trash2 size={16}/></button>
        </article>)}</div>}
    </section>
    <p className="fs-privacy">Drafts are private to this browser. Sharing public links and collecting submissions are not available yet.</p>
  </div></div>;
}

function Setup({ studio }) {
  const countValid = Number.isInteger(Number(studio.questionCount)) && Number(studio.questionCount) >= FORM_LIMITS.minQuestions && Number(studio.questionCount) <= FORM_LIMITS.maxQuestions;
  return <div className="ps-config fs-setup-page">
    <button type="button" className="ps-back-button ps-config-back" onClick={studio.goHome}><ArrowLeft size={16}/> All forms</button>
    <div className="ps-form-layout fs-setup-grid"><div className="ps-config-main fs-setup-main">
    <header className="ps-page-intro fs-page-heading"><div className="fs-overline"><Sparkles size={15}/> FORM BUILDER</div><h1>Create a form</h1><p>Describe your goal and edit every generated question before printing or saving as PDF.</p></header>
    <section className="fs-panel fs-main-setup">
      <label htmlFor="fs-prompt">What would you like to create?</label>
      <textarea id="fs-prompt" maxLength={FORM_LIMITS.maxPrompt} rows={7} value={studio.prompt} onChange={(event) => studio.setPrompt(event.target.value)} placeholder="Example: Create an anonymous 10-question survey about students’ experience with online classes, using clear unbiased questions and a 1–5 rating scale."/>
      <div className="fs-setup-hint">Specify the audience, topic and what you want to learn from the responses.</div>
      <Alert message={studio.error} dismiss={() => studio.setError('')}/>
      <div className="fs-setup-actions">
        <button type="button" className="fs-primary" disabled={studio.status !== 'idle' || !countValid || !studio.prompt.trim()} onClick={studio.generate}>
          {studio.status === 'generating' ? <LoaderCircle className="fs-spinner" size={17}/> : <Sparkles size={17}/>}{studio.status === 'generating' ? 'Generating…' : 'Generate form'}
        </button>
        <button type="button" className="fs-secondary" disabled={studio.status !== 'idle'} onClick={studio.createBlank}>Start from blank</button>
        {studio.status === 'generating' && <button className="fs-text-button" type="button" onClick={studio.cancelGeneration}>Cancel</button>}
      </div>
      {studio.status === 'generating' && <p className="fs-progress-text" role="status">{studio.generationStage}</p>}
    </section>
    </div>
    <aside className="ps-form-options fs-panel fs-settings"><div className="ps-options-heading fs-settings-heading"><ListChecks size={17}/> Form settings</div>
      <div className="fs-field"><label>Type</label><div className="fs-kind-list" role="group" aria-label="Form type">{FORM_OPTIONS.map((option) =>
        <button type="button" aria-pressed={studio.kind === option.id} className={studio.kind === option.id ? 'active' : ''} key={option.id} onClick={() => studio.setKind(option.id)}>
          <strong>{option.title}</strong><small>{option.detail}</small>
        </button>)}</div></div>
      <div className="fs-field"><label htmlFor="fs-count">Number of questions</label><input id="fs-count" type="number" min={FORM_LIMITS.minQuestions} max={FORM_LIMITS.maxQuestions} step="1" value={studio.questionCount} onChange={(event) => studio.setQuestionCount(event.target.value)} aria-invalid={!countValid} />
        <small>{countValid ? `${FORM_LIMITS.minQuestions}–${FORM_LIMITS.maxQuestions} questions` : `Enter a whole number from ${FORM_LIMITS.minQuestions} to ${FORM_LIMITS.maxQuestions}.`}</small></div>
      <div className="fs-field"><label htmlFor="fs-language">Language</label><select id="fs-language" value={studio.language} onChange={(event) => studio.setLanguage(event.target.value)}>
        <option value="auto">Auto detect</option><option value="hr">Croatian</option><option value="en">English</option>
      </select></div>
    </aside></div>
  </div>;
}

function FormQuestion({ question, index, answer, onAnswer, invalid }) {
  const radio = question.type === 'single';
  const multiple = question.type === 'multiple';
  const common = { id: `fs-answer-${question.id}`, name: question.id };
  const content = hasOptions(question.type) && question.type !== 'dropdown'
    ? <div className="fs-answers-list">{question.options.map((option) => <label className="fs-answer-option" key={option.id}>
      <input type={radio ? 'radio' : 'checkbox'} name={question.id} checked={multiple ? (answer || []).includes(option.id) : answer === option.id}
        onChange={() => onAnswer(question.id, multiple ? (answer || []).includes(option.id) ? (answer || []).filter((item) => item !== option.id) : [...(answer || []), option.id] : option.id)}/>
      <span>{option.label}</span></label>)}</div>
    : question.type === 'dropdown' ? <select {...common} value={answer || ''} onChange={(event) => onAnswer(question.id, event.target.value)}>
      <option value="">Choose an option</option>{question.options.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
    </select>
    : question.type === 'paragraph' ? <textarea {...common} rows={3} placeholder="Your answer" value={answer || ''} onChange={(event) => onAnswer(question.id, event.target.value)}/>
    : question.type === 'date' ? <input {...common} type="date" value={answer || ''} onChange={(event) => onAnswer(question.id, event.target.value)}/>
    : question.type === 'rating' ? <div className="fs-rating">{[1,2,3,4,5].map((n) => <label key={n}>
      <input type="radio" name={question.id} checked={Number(answer) === n} onChange={() => onAnswer(question.id, n)}/><span>{n}</span>
    </label>)}</div>
    : <input {...common} type="text" placeholder="Your answer" value={answer || ''} onChange={(event) => onAnswer(question.id, event.target.value)}/>;
  return <fieldset className={`fs-preview-question${invalid ? ' fs-invalid' : ''}`}>
    <legend><span className="fs-question-number">{pad(index)}</span>{question.title}{question.required && <span className="fs-required" aria-label="Required">*</span>}</legend>
    {question.description && <p>{question.description}</p>}
    {content}
    {invalid && <small className="fs-required-message">This question is required.</small>}
  </fieldset>;
}

function Preview({ form, selectedQuestion }) {
  const [answers, setAnswers] = useState({});
  const [result, setResult] = useState(null);
  const [missing, setMissing] = useState([]);
  useEffect(() => { setAnswers({}); setResult(null); setMissing([]); }, [form.title, form.questions.length]);
  const answer = (id, value) => { setAnswers((current) => ({ ...current, [id]: value })); setMissing((current) => current.filter((item) => item !== id)); setResult(null); };
  const submit = (event) => {
    event.preventDefault();
    const failures = form.questions.filter((question) => question.required && (Array.isArray(answers[question.id]) ? answers[question.id].length === 0 : !String(answers[question.id] ?? '').trim())).map((q) => q.id);
    setMissing(failures);
    if (failures.length) return;
    if (form.kind === 'quiz') {
      const graded = form.questions.filter((question) => question.correctAnswers.length > 0);
      const correct = graded.filter((question) => {
        const given = Array.isArray(answers[question.id]) ? [...answers[question.id]].sort() : answers[question.id] ? [answers[question.id]] : [];
        return JSON.stringify(given) === JSON.stringify([...question.correctAnswers].sort());
      }).length;
      setResult(graded.length ? `Preview score: ${correct} of ${graded.length} graded questions correct.` : 'Preview complete. No answer keys have been set.');
    } else setResult('Preview complete. Answers are not submitted or stored.');
  };
  return <div className="fs-form-sheet" id="fs-printable-form"><header className="fs-sheet-title"><span>CODAROX / FORMS STUDIO</span><h2>{form.title}</h2>{form.description && <p>{form.description}</p>}</header>
    <form noValidate onSubmit={submit} className="fs-form-preview">
      {form.questions.length ? form.questions.map((question, index) => <div key={question.id} className={index === selectedQuestion ? 'fs-selected-preview-question' : undefined}><FormQuestion question={question} index={index} answer={answers[question.id]} onAnswer={answer} invalid={missing.includes(question.id)}/></div>)
        : <p className="fs-preview-empty">Add a question to start building your form.</p>}
      {form.questions.length > 0 && <button type="submit" className="fs-primary fs-preview-submit">Test form</button>}
      {result && <p className="fs-preview-result" role="status">{result}</p>}
      {missing.length > 0 && <p className="fs-preview-result" role="alert">Complete all required questions.</p>}
    </form><div className="fs-sheet-footnote">Local preview only. No answers are transmitted or collected.</div>
  </div>;
}

function Editor({ studio }) {
  const form = studio.form;
  const selected = form.questions[studio.selected];
  const updateOption = (index, label) => {
    const options = selected.options.map((option, i) => i === index ? { ...option, label } : option);
    studio.updateQuestion(studio.selected, { options });
  };
  const changeType = (type) => {
    const options = hasOptions(type) ? (selected.options.length >= 2 ? selected.options : [
      { id: `${selected.id}-option-1`, label: 'Option 1' }, { id: `${selected.id}-option-2`, label: 'Option 2' },
    ]) : [];
    studio.updateQuestion(studio.selected, { type, options, correctAnswers: [] });
  };
  const updateCorrect = (id) => {
    const isMultiple = selected.type === 'multiple';
    const current = selected.correctAnswers || [];
    studio.updateQuestion(studio.selected, { correctAnswers: isMultiple ? current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id] : [id] });
  };
  return <div className="ps-workspace fs-workspace">
    <header className="ps-workspace-header fs-workspace-header">
      <button type="button" className="ps-back-button ps-workspace-back" onClick={studio.goHome} aria-label="All forms"><ArrowLeft size={16}/><span>All forms</span></button>
      <div className="ps-deck-label fs-workspace-label"><span>FORM DRAFT · {studio.saveStatus === 'saving' ? 'SAVING…' : studio.saveStatus === 'error' ? 'SAVE FAILED' : 'SAVED LOCALLY'}</span><strong>{form.title}</strong></div>
      <button type="button" className="ps-add-slide ps-header-add-slide" onClick={() => studio.addQuestion()} disabled={form.questions.length >= FORM_LIMITS.maxQuestions}><Plus size={16}/> Add question</button>
      <div className="fs-toolbar-actions ps-export-button"><button type="button" className="fs-primary" onClick={() => window.print()}><Printer size={16}/><span>Print / PDF</span></button></div>
    </header>
    <div className="ps-workspace-body fs-workspace-body">
      <nav className="ps-slide-rail fs-question-rail" aria-label="Form questions">
        <div className="ps-rail-heading"><span>QUESTIONS</span><span>{form.questions.length}</span></div>
        <StudioRailList
          items={form.questions}
          selectedIndex={studio.selected}
          onSelect={studio.select}
          onReorder={studio.reorderQuestion}
          onDelete={studio.deleteQuestion}
          itemLabel="question"
          minimumItems={0}
        />
        <button className="ps-add-slide ps-rail-add-slide" type="button" disabled={form.questions.length >= FORM_LIMITS.maxQuestions} onClick={() => studio.addQuestion()}><Plus size={16}/> Add question</button>
      </nav>
      <section className="ps-preview-stage fs-preview-stage" aria-label="Form preview">
        <div className="ps-preview-toolbar"><span>LIVE PREVIEW</span><span>Interactive · Local only</span></div>
        <div className="ps-history-toolbar fs-history-toolbar" role="group" aria-label="Question editing history">
          <button disabled={!studio.canUndo} type="button" onClick={studio.undo} aria-label="Undo"><Undo2 size={16}/> Undo</button>
          <button disabled={!studio.canRedo} type="button" onClick={studio.redo} aria-label="Redo"><Redo2 size={16}/> Redo</button>
          <button type="button" className="ps-restore-original" onClick={studio.restoreOriginal} disabled={!studio.canRestoreOriginal} title="Restore original form"><RotateCcw size={15}/> Restore original</button>
        </div>
        <Preview form={form} selectedQuestion={studio.selected}/>
      </section>
      <aside className="ps-edit-panel fs-inspector" aria-label="Edit form properties">
        <div className="fs-inspector-header"><small>EDIT FORM</small><strong>Properties</strong></div>
        <div className="fs-field"><label htmlFor="fs-form-title">Form title</label><input id="fs-form-title" maxLength={120} value={form.title} onChange={(event) => studio.updateForm({ title: event.target.value })}/></div>
        <div className="fs-field"><label htmlFor="fs-form-description">Description</label><textarea id="fs-form-description" rows={2} maxLength={800} value={form.description} onChange={(event) => studio.updateForm({ description: event.target.value })}/></div>
        {selected && <><div className="fs-inspector-divider"/><div className="fs-inspector-header"><small>QUESTION {pad(studio.selected)}</small><strong>Question settings</strong></div>
          <div className="fs-field"><label htmlFor="fs-question-title">Question</label><textarea id="fs-question-title" rows={3} maxLength={280} value={selected.title} onChange={(event) => studio.updateQuestion(studio.selected, { title: event.target.value })}/></div>
          <div className="fs-field"><label htmlFor="fs-question-description">Help text (optional)</label><textarea id="fs-question-description" rows={2} maxLength={320} value={selected.description} onChange={(event) => studio.updateQuestion(studio.selected, { description: event.target.value })}/></div>
          <div className="fs-field"><label htmlFor="fs-question-type">Answer type</label><select id="fs-question-type" value={selected.type} onChange={(event) => changeType(event.target.value)}>{QUESTION_TYPES.map((type) => <option key={type} value={type}>{QUESTION_NAMES[type]}</option>)}</select></div>
          <div className="fs-checkbox-field"><Switch id="fs-question-required" checked={selected.required} onCheckedChange={(checked) => studio.updateQuestion(studio.selected, { required: checked })}/><label htmlFor="fs-question-required">Required question</label></div>
          {hasOptions(selected.type) && <div className="fs-field"><label>Answer options</label>{selected.options.map((option, i) => <div key={option.id} className="fs-option-editor"><input aria-label={`Option ${i + 1}`} value={option.label} maxLength={160} onChange={(event) => updateOption(i, event.target.value)}/>
            <button type="button" disabled={selected.options.length <= 2} aria-label={`Remove option ${i + 1}`} onClick={() => studio.updateQuestion(studio.selected, { options: selected.options.filter((_, idx) => idx !== i), correctAnswers: selected.correctAnswers.filter((id) => id !== option.id) })}><X size={15}/></button></div>)}
            <button className="fs-inline-add" type="button" disabled={selected.options.length >= FORM_LIMITS.maxOptions} onClick={() => studio.updateQuestion(studio.selected, { options: [...selected.options, { id: crypto.randomUUID(), label: `Option ${selected.options.length + 1}` }] })}><Plus size={14}/> Add option</button></div>}
          {form.kind === 'quiz' && hasOptions(selected.type) && <div className="fs-field"><label>Correct answer key (optional)</label><div className="fs-key-options">{selected.options.map((option) => <label key={option.id}>
            <input type={selected.type === 'multiple' ? 'checkbox' : 'radio'} name={`fs-correct-${selected.id}`} checked={selected.correctAnswers.includes(option.id)} onChange={() => updateCorrect(option.id)}/>
            <span>{option.label}</span></label>)}</div></div>}
        </>}
        <Alert message={studio.error} dismiss={() => studio.setError('')}/>
      </aside>
    </div>
  </div>;
}

export function FormsStudio() {
  const { formsStudio } = useApp();
  return <div className="fs-root">
    {formsStudio.screen === 'editor' && formsStudio.form ? <Editor studio={formsStudio} /> : formsStudio.screen === 'setup' ? <Setup studio={formsStudio}/> : <Home studio={formsStudio}/>}
  </div>;
}
