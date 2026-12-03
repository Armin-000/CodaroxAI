import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateForm, validateFormRequest, parseGeneratedForm, makeBlankForm, FORM_LIMITS,
} from '../shared/forms/formSchema.js';
import { formHistoryReducer, emptyFormHistory, insertQuestion, moveQuestion, removeQuestion, changeQuestion } from '../src/features/forms/utils/formHistory.js';

const quiz = {
  title: 'Test znanja', kind: 'quiz', language: 'hr', description: 'Provjera gradiva', questions: [
    { title: 'Glavni grad Hrvatske?', type: 'single', options: ['Rijeka', 'Zagreb', 'Split'], correctAnswers: [1], required: true },
    { title: 'Označi točne odgovore', type: 'multiple', options: ['A', 'B', 'C'], correctAnswers: [0, 2] },
    { title: 'Obrazloži izbor', type: 'paragraph' },
  ],
};

test('form request validates type, prompt and question count', () => {
  assert.equal(validateFormRequest({ kind: 'survey', language: 'hr', prompt: 'Students', questionCount: 10 }).questionCount, 10);
  assert.throws(() => validateFormRequest({ kind: 'survey', prompt: '', questionCount: 10 }), /Describe/);
  assert.throws(() => validateFormRequest({ kind: 'unknown', prompt: 'Students', questionCount: 10 }), /type/);
  assert.throws(() => validateFormRequest({ kind: 'survey', prompt: 'Students', questionCount: 21 }), /questions/);
  assert.equal(FORM_LIMITS.maxQuestions, 20);
});

test('AI quiz answer keys survive validation and JSON extraction', () => {
  const form = parseGeneratedForm('```json\n' + JSON.stringify(quiz) + '\n```', { kind: 'quiz', language: 'hr' });
  assert.equal(form.kind, 'quiz');
  assert.deepEqual(form.questions[0].correctAnswers, ['question-1-option-2']);
  assert.deepEqual(form.questions[1].correctAnswers, ['question-2-option-1', 'question-2-option-3']);
  assert.equal(form.questions[2].correctAnswers.length, 0);
});

test('form JSON import rejects malformed input, invalid choice questions and large forms', () => {
  assert.throws(() => parseGeneratedForm('bad'), /valid form/);
  assert.throws(() => validateForm({ title: '', questions: [] }), /title/);
  assert.throws(() => validateForm({ title: 'X', questions: Array(21).fill({ title: 'Q' }) }), /at most/);
  assert.throws(() => validateForm({ title: 'X', questions: [{ title: 'Q', type: 'single', options: ['One'] }] }), /at least two/);
  assert.equal(validateForm({ title: '<script>alert(1)</script>', questions: [] }).title, '<script>alert(1)</script>'); // React escapes text nodes.
});

test('choice IDs and answer keys are preserved when questions move', () => {
  const original = validateForm(quiz);
  const moved = moveQuestion(original, 0, 2);
  assert.equal(moved.questions[2].title, original.questions[0].title);
  assert.deepEqual(moved.questions[2].correctAnswers, ['question-3-option-2']);
  const removed = removeQuestion(moved, 0);
  assert.deepEqual(removed.questions[1].correctAnswers, ['question-2-option-2']);
  const changed = changeQuestion(removed, 1, { title: 'Updated title' });
  assert.equal(changed.questions[1].title, 'Updated title');
});

test('blank form supports adding questions and undo/redo', () => {
  const blank = makeBlankForm('survey');
  assert.equal(blank.questions.length, 0);
  const populated = insertQuestion(blank, -1);
  assert.equal(populated.questions.length, 1);
  assert.equal(populated.questions[0].options.length, 2);
  let state = formHistoryReducer(emptyFormHistory, { type: 'load', form: blank });
  state = formHistoryReducer(state, { type: 'edit', form: populated, selected: 0 });
  assert.equal(state.past.length, 1);
  state = formHistoryReducer(state, { type: 'undo' });
  assert.equal(state.present.questions.length, 0);
  state = formHistoryReducer(state, { type: 'redo' });
  assert.equal(state.present.questions.length, 1);
});

test('survey answers never contain quiz-specific answer keys', () => {
  const form = validateForm({ ...quiz, kind: 'survey' });
  assert.ok(form.questions.every((question) => question.correctAnswers.length === 0));
});

test('continuous typing merges into one undo step without swallowing structural edits', () => {
  let state = formHistoryReducer(emptyFormHistory, { type: 'load', form: makeBlankForm() });
  const base = state.present;
  state = formHistoryReducer(state, { type: 'edit', form: { ...base, title: 'R' }, mergeKey: 'form:title', at: 1000 });
  state = formHistoryReducer(state, { type: 'edit', form: { ...base, title: 'Report' }, mergeKey: 'form:title', at: 1200 });
  assert.equal(state.past.length, 1);
  state = formHistoryReducer(state, { type: 'edit', form: insertQuestion(state.present, -1), at: 1300 });
  assert.equal(state.past.length, 2);
  state = formHistoryReducer(state, { type: 'undo' });
  assert.equal(state.present.questions.length, 0);
  state = formHistoryReducer(state, { type: 'undo' });
  assert.equal(state.present.title, 'Untitled form');
});
