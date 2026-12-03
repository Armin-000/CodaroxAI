import { reindexForm } from '../../../../shared/forms/formSchema.js';
import { moveItemTo } from '../../studio/utils/itemOrder.js';

export const emptyFormHistory = Object.freeze({ present: null, original: null, selected: 0, past: [], future: [], lastEdit: null });
const LIMIT = 45;

export function formHistoryReducer(state, action) {
  switch (action.type) {
    case 'load': return { present: action.form, original: action.original || action.form, selected: 0, past: [], future: [], lastEdit: null };
    case 'clear': return { ...emptyFormHistory };
    case 'select': return { ...state, selected: Math.max(0, Math.min(Number(action.index) || 0, (state.present?.questions.length || 1) - 1)), lastEdit: null };
    case 'edit': {
      if (!state.present || !action.form || JSON.stringify(state.present) === JSON.stringify(action.form)) return state;
      const merge = Boolean(action.mergeKey && state.lastEdit?.key === action.mergeKey && action.at - state.lastEdit.at < 800 && state.future.length === 0);
      return {
        ...state,
        present: action.form, selected: Math.max(0, Math.min(action.selected ?? state.selected, Math.max(action.form.questions.length - 1, 0))),
        past: merge ? state.past : [...state.past, { form: state.present, selected: state.selected }].slice(-LIMIT), future: [],
        lastEdit: action.mergeKey ? { key: action.mergeKey, at: action.at } : null,
      };
    }
    case 'undo': {
      if (!state.past.length) return state;
      const item = state.past.at(-1);
      return { ...state, present: item.form, selected: item.selected, past: state.past.slice(0, -1), future: [{ form: state.present, selected: state.selected }, ...state.future].slice(0, LIMIT), lastEdit: null };
    }
    case 'redo': {
      if (!state.future.length) return state;
      const [item, ...remaining] = state.future;
      return { ...state, present: item.form, selected: item.selected, past: [...state.past, { form: state.present, selected: state.selected }].slice(-LIMIT), future: remaining, lastEdit: null };
    }
    case 'restore': {
      if (!state.present || !state.original || JSON.stringify(state.present) === JSON.stringify(state.original)) return state;
      return {
        ...state, present: state.original, selected: 0,
        past: [...state.past, { form: state.present, selected: state.selected }].slice(-LIMIT),
        future: [], lastEdit: null,
      };
    }
    default: return state;
  }
}

export function changeQuestion(form, index, patch) {
  if (!form?.questions[index]) return form;
  const questions = form.questions.map((question, i) => i === index ? { ...question, ...patch } : question);
  return reindexForm({ ...form, questions });
}

export function insertQuestion(form, afterIndex, type = 'single') {
  if (form.questions.length >= 20) return form;
  const question = {
    id: crypto.randomUUID(), title: 'New question', description: '', required: false, type,
    options: ['single', 'multiple', 'dropdown'].includes(type) ? [
      { id: crypto.randomUUID(), label: 'Option 1' }, { id: crypto.randomUUID(), label: 'Option 2' },
    ] : [], correctAnswers: [],
  };
  const questions = [...form.questions];
  questions.splice(Math.max(0, afterIndex + 1), 0, question);
  return reindexForm({ ...form, questions });
}

export function removeQuestion(form, index) {
  return form.questions.length > 0 ? reindexForm({ ...form, questions: form.questions.filter((_, i) => i !== index) }) : form;
}

export function moveQuestion(form, from, to) {
  const questions = moveItemTo(form.questions, from, to);
  return questions === form.questions ? form : reindexForm({ ...form, questions });
}
