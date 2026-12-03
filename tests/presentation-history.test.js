import assert from "node:assert/strict";
import { test } from "node:test";
import { emptyPresentationHistory, presentationHistoryReducer as run } from "../src/features/presentations/utils/presentationHistory.js";

const original = () => ({
  title: "UX laws", style: "academic", sources: [],
  slides: [
    { id: "a", layout: "cover", title: "Start", points: [] },
    { id: "b", layout: "section", title: "Core", points: [] },
    { id: "c", layout: "closing", title: "End", points: [] },
  ],
});
const load = () => run(emptyPresentationHistory, { type: "load", outline: original() });
const ids = (s) => s.present.slides.map((slide) => slide.id);

test("undo/redo covers slide title and preserves source outline", () => {
  let state = load();
  state = run(state, { type: "edit-slide", index: 1, patch: { title: "New" }, key: "slide:b:title", at: 1000 });
  state = run(state, { type: "edit-slide", index: 1, patch: { title: "New title" }, key: "slide:b:title", at: 1100 });
  assert.equal(state.past.length, 1, "consecutive typing should be a single undo step");
  assert.equal(state.original.slides[1].title, "Core");
  state = run(state, { type: "undo" });
  assert.equal(state.present.slides[1].title, "Core");
  state = run(state, { type: "redo" });
  assert.equal(state.present.slides[1].title, "New title");
});

test("reorder undo/redo restores identity and selection", () => {
  let state = load();
  state = run(state, { type: "select", index: 1 });
  state = run(state, { type: "move", from: 1, to: 0 });
  assert.deepEqual(ids(state), ["b", "a", "c"]);
  assert.equal(state.selected, 0);
  state = run(state, { type: "undo" });
  assert.deepEqual(ids(state), ["a", "b", "c"]);
  assert.equal(state.selected, 1);
  state = run(state, { type: "redo" });
  assert.equal(state.selected, 0);
});

test("delete, add, undo and redo preserve slide content", () => {
  let state = load();
  state = run(state, { type: "delete", index: 1 });
  assert.deepEqual(ids(state), ["a", "c"]);
  state = run(state, { type: "add", slide: { id: "new", layout: "bullets", title: "New slide", points: [] } });
  assert.deepEqual(ids(state), ["a", "new", "c"]);
  state = run(state, { type: "undo" });
  assert.deepEqual(ids(state), ["a", "c"]);
  state = run(state, { type: "undo" });
  assert.deepEqual(ids(state), ["a", "b", "c"]);
  state = run(state, { type: "redo" });
  assert.deepEqual(ids(state), ["a", "c"]);
});

test("new edits invalidate redo history", () => {
  let state = load();
  state = run(state, { type: "edit-deck", patch: { title: "Edited" }, key: "deck:title", at: 10 });
  state = run(state, { type: "undo" });
  assert.equal(state.future.length, 1);
  state = run(state, { type: "edit-deck", patch: { title: "Another" }, key: "deck:title", at: 20 });
  assert.equal(state.future.length, 0);
});

test("restore original can be undone, even after a destructive edit", () => {
  let state = load();
  state = run(state, { type: "delete", index: 0 });
  const modified = state.present;
  state = run(state, { type: "restore" });
  assert.deepEqual(ids(state), ["a", "b", "c"]);
  assert.equal(state.present, state.original);
  state = run(state, { type: "undo" });
  assert.equal(state.present, modified);
  assert.deepEqual(ids(state), ["b", "c"]);
});

test("loading stored original resets edit timeline, including older decks", () => {
  const source = original();
  const edited = { ...source, title: "An edited deck" };
  let state = run(emptyPresentationHistory, { type: "load", outline: edited, original: source });
  state = run(state, { type: "restore" });
  assert.equal(state.present.title, "UX laws");
  state = run(state, { type: "load", outline: edited });
  assert.equal(state.original, edited, "legacy decks without baseline use current state");
  assert.equal(state.past.length, 0);
});

test("generated artwork does not create undo steps and survives undo", () => {
  let state = load();
  state = run(state, { type: "edit-slide", index: 1, patch: { title: "Modified" }, at: 10 });
  state = run(state, { type: "artwork", slideId: "a", artwork: "data:image/png;base64,AAAA" });
  assert.equal(state.past.length, 1);
  assert.equal(state.original.slides[0].artwork, "data:image/png;base64,AAAA");
  state = run(state, { type: "undo" });
  assert.equal(state.present.slides[0].artwork, "data:image/png;base64,AAAA");
});

test("history is bounded and no-op changes do not create entries", () => {
  let state = load();
  state = run(state, { type: "edit-slide", index: 1, patch: { title: "Core" }, at: 10 });
  assert.equal(state.past.length, 0);
  for (let i = 0; i < 70; i += 1) state = run(state, { type: "edit-slide", index: 1, patch: { title: `v${i}` }, at: 1000 + i * 900 });
  assert.equal(state.past.length, 50);
  assert.equal(state.original.slides[1].title, "Core");
});
