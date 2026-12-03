import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { moveItemTo, slotToIndex, selectionAfterMove } from '../src/features/studio/utils/itemOrder.js';
import { moveSlideTo, slotToSlideIndex } from '../src/features/presentations/utils/slideOrder.js';
import { validateForm } from '../shared/forms/formSchema.js';
import { moveQuestion, formHistoryReducer, emptyFormHistory } from '../src/features/forms/utils/formHistory.js';

const items = Object.freeze([{id:'a'},{id:'b'},{id:'c'},{id:'d'}]);

test('slide and question reordering share the same ordering primitive', () => {
  for (let from = 0; from < items.length; from++) {
    for (let to = 0; to < items.length; to++) {
      assert.deepEqual(moveSlideTo(items, from, to), moveItemTo(items, from, to));
    }
  }
  assert.equal(moveSlideTo(items, 0, 3)[3], items[0]);
  assert.equal(moveSlideTo(items, -1, 2), items);
});

test('drop slots work at both ends and while dragging left or right', () => {
  assert.equal(slotToIndex(0, 4, 4), 3);
  assert.equal(slotToIndex(3, 0, 4), 0);
  assert.equal(slotToIndex(2, 3, 4), 2);
  assert.equal(slotToIndex(0, -1, 4), null);
  assert.equal(slotToSlideIndex(3, 0, 4), slotToIndex(3, 0, 4));
});

test('form moves preserve quiz answer keys and support undo', () => {
  const start = validateForm({ kind:'quiz', title:'Exam', questions: [
    {title:'First',type:'single',options:['A','B'],correctAnswers:[1]},
    {title:'Second',type:'short'},
    {title:'Third',type:'single',options:['Y','Z'],correctAnswers:[0]},
  ]});
  const moved = moveQuestion(start, 0, 2);
  assert.deepEqual(moved.questions.map(q=>q.title), ['Second','Third','First']);
  assert.deepEqual(moved.questions[2].correctAnswers, ['question-3-option-2']);
  assert.equal(selectionAfterMove(1, 0, 2), 0);
  let state = formHistoryReducer(emptyFormHistory, {type:'load',form:start});
  state = formHistoryReducer(state, {type:'edit',form:moved,selected:0,at:0});
  assert.equal(state.present.questions[2].title,'First');
  state = formHistoryReducer(state, {type:'undo'});
  assert.equal(state.present.questions[0].title,'First');
  state = formHistoryReducer(state, {type:'redo'});
  assert.equal(state.present.questions[2].title,'First');
});

test('both studio rails render from one implementation', () => {
  const studio = readFileSync(new URL('../src/features/studio/components/StudioRailList.jsx', import.meta.url), 'utf8');
  const slides = readFileSync(new URL('../src/features/presentations/components/SlideRailList.jsx', import.meta.url), 'utf8');
  const forms = readFileSync(new URL('../src/features/forms/components/FormsStudio.jsx', import.meta.url), 'utf8');
  assert.match(slides, /<StudioRailList/);
  assert.match(forms, /<StudioRailList/);
  for (const behavior of ['onPointerDown','onPointerMove','onPointerUp','onKeyDown','ps-slide-delete','ps-slide-dragging']) {
    assert.match(studio, new RegExp(behavior));
  }
  assert.match(forms, /ps-header-add-slide/);
  assert.match(forms, /ps-rail-add-slide/);
  assert.doesNotMatch(forms, /fs-question-actions|Move question up|Move question down/);
});

test('form Restore original works after editing and can be undone', () => {
  const original = validateForm({ title: 'Generated', kind: 'survey', questions: [
    { title: 'A', type: 'short' }, { title: 'B', type: 'short' }, { title: 'C', type: 'short' },
  ] });
  let state = formHistoryReducer(emptyFormHistory, { type:'load', form: original });
  const edited = { ...original, title: 'Edited' };
  state = formHistoryReducer(state, { type:'edit', form:edited, selected:2, at:123 });
  assert.equal(state.original, original);
  state = formHistoryReducer(state, { type:'restore' });
  assert.equal(state.present.title, 'Generated');
  assert.equal(state.selected, 0);
  assert.equal(state.original, original);
  state = formHistoryReducer(state, { type:'undo' });
  assert.equal(state.present.title, 'Edited');
  assert.equal(state.selected, 2);
  state = formHistoryReducer(state, { type:'redo' });
  assert.equal(state.present.title, 'Generated');
});

test('opening an earlier form preserves original baseline for future restores', () => {
  const source = validateForm({ title:'Original AI', questions:[] });
  const edited = { ...source, title:'Current saved draft' };
  let state = formHistoryReducer(emptyFormHistory, { type:'load', form:edited, original:source });
  state = formHistoryReducer(state, { type:'restore' });
  assert.equal(state.present.title, 'Original AI');
  const older = formHistoryReducer(emptyFormHistory, { type:'load', form:edited });
  assert.equal(older.original, edited);
});
