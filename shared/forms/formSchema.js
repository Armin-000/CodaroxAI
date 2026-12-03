/** Shared contract for AI output, editing, and file import/export. */
export const FORM_KINDS = Object.freeze(['survey', 'quiz', 'feedback', 'registration']);
export const QUESTION_TYPES = Object.freeze(['single', 'multiple', 'short', 'paragraph', 'rating', 'dropdown', 'date']);
export const FORM_LANGUAGES = Object.freeze(['auto', 'hr', 'en']);
export const FORM_LIMITS = Object.freeze({ minQuestions: 3, maxQuestions: 20, maxOptions: 10, maxTitle: 120, maxPrompt: 1600 });

const clean = (value, max) => typeof value === 'string' ? value.replace(/[\x00-\x1f\x7f]/g, '').trim().slice(0, max) : '';
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

export function validateFormRequest(value) {
  if (!isObject(value)) throw new Error('Invalid form request.');
  const prompt = clean(value.prompt, FORM_LIMITS.maxPrompt);
  const kind = value.kind || 'survey';
  const language = value.language || 'auto';
  const count = Number(value.questionCount);
  if (!prompt) throw new Error('Describe what the form should ask.');
  if (!FORM_KINDS.includes(kind)) throw new Error('Unsupported form type.');
  if (!FORM_LANGUAGES.includes(language)) throw new Error('Unsupported language.');
  if (!Number.isInteger(count) || count < FORM_LIMITS.minQuestions || count > FORM_LIMITS.maxQuestions) {
    throw new Error(`Choose ${FORM_LIMITS.minQuestions}–${FORM_LIMITS.maxQuestions} questions.`);
  }
  return { prompt, kind, language, questionCount: count };
}

/** Normalize without accepting arbitrary HTML or unbounded AI-generated objects. */
export function validateForm(value) {
  if (!isObject(value)) throw new Error('Invalid form.');
  const kind = FORM_KINDS.includes(value.kind) ? value.kind : 'survey';
  const language = FORM_LANGUAGES.includes(value.language) ? value.language : 'auto';
  const title = clean(value.title, FORM_LIMITS.maxTitle);
  if (!title) throw new Error('The form needs a title.');
  if (!Array.isArray(value.questions) || value.questions.length > FORM_LIMITS.maxQuestions) {
    throw new Error(`Forms can contain at most ${FORM_LIMITS.maxQuestions} questions.`);
  }
  const questions = value.questions.map((raw, index) => {
    if (!isObject(raw)) throw new Error(`Invalid question ${index + 1}.`);
    const type = QUESTION_TYPES.includes(raw.type) ? raw.type : 'short';
    const title = clean(raw.title, 280);
    if (!title) throw new Error(`Question ${index + 1} requires text.`);
    const id = `question-${index + 1}`;
    const needsOptions = ['single', 'multiple', 'dropdown'].includes(type);
    let options = [];
    let sourceOptions = [];
    if (needsOptions) {
      sourceOptions = (Array.isArray(raw.options) ? raw.options : []).slice(0, FORM_LIMITS.maxOptions)
        .map((option) => ({ id: isObject(option) ? clean(option.id, 80) : '', label: clean(isObject(option) ? option.label : option, 160) }))
        .filter((option) => option.label);
      options = sourceOptions.map((option, optionIndex) => ({ id: `${id}-option-${optionIndex + 1}`, label: option.label }));
      if (options.length < 2) throw new Error(`Question ${index + 1} requires at least two options.`);
    }
    // AI can use a numeric index or the source option ID/label for the quiz answer key.
    const rawCorrect = Array.isArray(raw.correctAnswers) ? raw.correctAnswers : [];
    const correctAnswers = kind === 'quiz' && needsOptions
      ? [...new Set(rawCorrect.flatMap((choice) => {
        const i = Number.isInteger(choice) ? choice : sourceOptions.findIndex((option) => option.id === choice || option.label === choice);
        return i >= 0 && i < options.length ? [options[i].id] : [];
      }))].slice(0, type === 'multiple' ? FORM_LIMITS.maxOptions : 1)
      : [];
    return {
      id, title, type, required: Boolean(raw.required),
      description: clean(raw.description, 320), options,
      correctAnswers,
    };
  });
  return { version: 1, title, description: clean(value.description, 800), kind, language, questions };
}

/** A tolerant extractor for fenced JSON, with a strict data validator afterward. */
export function parseGeneratedForm(text, defaults = {}) {
  const value = String(text || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '');
  const start = value.indexOf('{');
  const end = value.lastIndexOf('}');
  if (start < 0 || end < start) throw new Error('AI did not return a valid form.');
  let parsed;
  try { parsed = JSON.parse(value.slice(start, end + 1)); }
  catch { throw new Error('AI returned invalid JSON. Please try again.'); }
  return validateForm({ ...parsed, ...defaults });
}

export function makeBlankForm(kind = 'survey', language = 'auto') {
  return validateForm({ title: 'Untitled form', description: '', kind, language, questions: [] });
}

export function reindexForm(form) {
  // IDs are intentionally canonical, but answer keys must follow their options.
  const questions = form.questions.map((question, index) => {
    const id = `question-${index + 1}`;
    const options = question.options.map((option, optionIndex) => ({ ...option, id: `${id}-option-${optionIndex + 1}` }));
    const answers = question.correctAnswers.map((oldId) => {
      const optionIndex = question.options.findIndex((option) => option.id === oldId);
      return optionIndex >= 0 ? options[optionIndex].id : null;
    }).filter(Boolean);
    return { ...question, id, options, correctAnswers: answers };
  });
  return { ...form, questions };
}
