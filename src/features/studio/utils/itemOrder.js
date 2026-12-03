/** Shared ordering primitives for Presentation Studio and Forms Studio. */
export function moveItemTo(slides, fromIndex, toIndex) {
  if (!Array.isArray(slides) || !Number.isInteger(fromIndex) || !Number.isInteger(toIndex)
    || fromIndex < 0 || toIndex < 0 || fromIndex >= slides.length || toIndex >= slides.length
    || fromIndex === toIndex) return slides;
  const reordered = slides.slice();
  const [moved] = reordered.splice(fromIndex, 1);
  reordered.splice(toIndex, 0, moved);
  return reordered;
}

export function slotToIndex(fromIndex, insertionSlot, count) {
  if (!Number.isInteger(fromIndex) || !Number.isInteger(insertionSlot) || !Number.isInteger(count)
    || fromIndex < 0 || fromIndex >= count || insertionSlot < 0 || insertionSlot > count) return null;
  return insertionSlot > fromIndex ? insertionSlot - 1 : insertionSlot;
}

export function selectionAfterMove(selectedIndex, fromIndex, toIndex) {
  if (selectedIndex === fromIndex) return toIndex;
  if (fromIndex < toIndex && selectedIndex > fromIndex && selectedIndex <= toIndex) return selectedIndex - 1;
  if (fromIndex > toIndex && selectedIndex >= toIndex && selectedIndex < fromIndex) return selectedIndex + 1;
  return selectedIndex;
}
