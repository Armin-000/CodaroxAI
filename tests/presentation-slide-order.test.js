import test from "node:test";
import assert from "node:assert/strict";
import { moveSlideTo, selectionAfterMove, slotToSlideIndex } from "../src/features/presentations/utils/slideOrder.js";

const original = ["A", "B", "C", "New slide", "End"];

test("move a newly created slide to the beginning", () => {
  assert.deepEqual(moveSlideTo(original, 3, 0), ["New slide", "A", "B", "C", "End"]);
});
test("move a slide to the end", () => {
  assert.deepEqual(moveSlideTo(original, 0, 4), ["B", "C", "New slide", "End", "A"]);
});
test("moving a slide forward or backward does not mutate the source", () => {
  const moved = moveSlideTo(original, 1, 3);
  assert.deepEqual(moved, ["A", "C", "New slide", "B", "End"]);
  assert.deepEqual(original, ["A", "B", "C", "New slide", "End"]);
});
test("invalid moves do not change the reference", () => {
  assert.equal(moveSlideTo(original, 2, 2), original);
  assert.equal(moveSlideTo(original, 2, -1), original);
  assert.equal(moveSlideTo(original, 2, 9), original);
  assert.equal(moveSlideTo(original, 2.5, 1), original);
});
test("insertion slots map correctly to destination indexes", () => {
  assert.equal(slotToSlideIndex(3, 0, 5), 0);
  assert.equal(slotToSlideIndex(0, 5, 5), 4);
  assert.equal(slotToSlideIndex(2, 4, 5), 3);
  assert.equal(slotToSlideIndex(2, 3, 5), 2);
  assert.equal(slotToSlideIndex(2, 2, 5), 2);
});
test("selected slide stays selected when it is itself moved", () => {
  assert.equal(selectionAfterMove(3, 3, 0), 0);
  assert.equal(selectionAfterMove(0, 0, 4), 4);
});
test("selected slide stays selected when a preceding slide is moved forward", () => {
  assert.equal(selectionAfterMove(2, 0, 4), 1);
  assert.equal(selectionAfterMove(4, 0, 3), 4);
});
test("selected slide stays selected when a following slide is moved backward", () => {
  assert.equal(selectionAfterMove(2, 4, 1), 3);
  assert.equal(selectionAfterMove(0, 4, 1), 0);
});
test("a no-op keeps the selected index", () => {
  assert.equal(selectionAfterMove(3, 0, 0), 3);
});
