import { moveSlideTo, selectionAfterMove } from "./slideOrder.js";

// Snapshots use immutable outline references; artwork is not repeatedly copied.
// The generated original is kept separately for Restore original.
export const HISTORY_LIMIT = 50;
export const emptyPresentationHistory = {
  present: null, original: null, selected: 0, past: [], future: [], lastEdit: null,
};

const clampIndex = (index, outline) => Math.min(
  Math.max(0, Number.isInteger(index) ? index : 0),
  Math.max(0, (outline?.slides?.length || 1) - 1),
);
const snapshot = (state) => ({ outline: state.present, selected: state.selected });

function commit(state, outline, selection, { key = null, at = 0 } = {}) {
  if (outline === state.present) return state;
  const group = key && state.lastEdit?.key === key
    && Number.isFinite(at) && at >= state.lastEdit.at && at - state.lastEdit.at <= 700;
  return {
    ...state,
    present: outline,
    selected: clampIndex(selection, outline),
    past: group ? state.past : [...state.past, snapshot(state)].slice(-HISTORY_LIMIT),
    future: [],
    lastEdit: key ? { key, at } : null,
  };
}

function applyArtwork(outline, slideId, artwork) {
  if (!outline) return outline;
  const index = outline.slides.findIndex((slide) => slide.id === slideId);
  if (index < 0 || outline.slides[index].artwork === artwork) return outline;
  return {
    ...outline,
    slides: outline.slides.map((slide, i) => i === index ? { ...slide, artwork } : slide),
  };
}

export function presentationHistoryReducer(state, action) {
  switch (action.type) {
    case "load":
      return {
        ...emptyPresentationHistory,
        present: action.outline,
        original: action.original || action.outline,
      };
    case "clear":
      return emptyPresentationHistory;
    case "select": {
      const proposed = typeof action.index === "function" ? action.index(state.selected) : action.index;
      const selected = clampIndex(proposed, state.present);
      return selected === state.selected && !state.lastEdit ? state
        : { ...state, selected, lastEdit: null };
    }
    case "edit-slide": {
      if (!state.present || !state.present.slides[action.index]) return state;
      const oldSlide = state.present.slides[action.index];
      if (Object.entries(action.patch).every(([key, value]) => oldSlide[key] === value)) return state;
      const next = {
        ...state.present,
        slides: state.present.slides.map((slide, index) => index === action.index ? { ...slide, ...action.patch } : slide),
      };
      return commit(state, next, state.selected, { key: action.key, at: action.at });
    }
    case "edit-deck": {
      if (!state.present) return state;
      if (Object.entries(action.patch).every(([key, value]) => state.present[key] === value)) return state;
      return commit(state, { ...state.present, ...action.patch }, state.selected, { key: action.key, at: action.at });
    }
    case "move": {
      const slides = state.present?.slides;
      const { from, to } = action;
      if (!slides || !Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < 0
        || from >= slides.length || to >= slides.length || from === to) return state;
      return commit(state,
        { ...state.present, slides: moveSlideTo(slides, from, to) },
        selectionAfterMove(state.selected, from, to));
    }
    case "delete": {
      const slides = state.present?.slides;
      const index = action.index;
      if (!slides || slides.length <= 2 || !Number.isInteger(index) || index < 0 || index >= slides.length) return state;
      const selected = state.selected > index ? state.selected - 1
        : state.selected === index ? Math.min(index, slides.length - 2) : state.selected;
      return commit(state, { ...state.present, slides: slides.filter((_, i) => i !== index) }, selected);
    }
    case "add": {
      const slides = state.present?.slides;
      if (!slides || slides.length >= 20) return state;
      const pos = slides.length - 1;
      return commit(state,
        { ...state.present, slides: [...slides.slice(0, pos), action.slide, ...slides.slice(pos)] }, pos);
    }
    case "undo": {
      if (!state.past.length) return state;
      const previous = state.past[state.past.length - 1];
      return {
        ...state, present: previous.outline, selected: clampIndex(previous.selected, previous.outline),
        past: state.past.slice(0, -1), future: [snapshot(state), ...state.future].slice(0, HISTORY_LIMIT),
        lastEdit: null,
      };
    }
    case "redo": {
      if (!state.future.length) return state;
      const next = state.future[0];
      return {
        ...state, present: next.outline, selected: clampIndex(next.selected, next.outline),
        past: [...state.past, snapshot(state)].slice(-HISTORY_LIMIT),
        future: state.future.slice(1), lastEdit: null,
      };
    }
    case "restore":
      if (!state.original || state.present === state.original) return state;
      return commit(state, state.original, 0);
    case "artwork": {
      if (!state.present) return state;
      return {
        ...state,
        present: applyArtwork(state.present, action.slideId, action.artwork),
        original: applyArtwork(state.original, action.slideId, action.artwork),
        past: state.past.map((item) => ({ ...item, outline: applyArtwork(item.outline, action.slideId, action.artwork) })),
        future: state.future.map((item) => ({ ...item, outline: applyArtwork(item.outline, action.slideId, action.artwork) })),
      };
    }
    default:
      return state;
  }
}
