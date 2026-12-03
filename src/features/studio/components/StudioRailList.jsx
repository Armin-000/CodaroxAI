import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Trash2 } from "lucide-react";
import { slotToIndex } from "../utils/itemOrder.js";

const TOUCH_HOLD_MS = 260;
const EDGE_SIZE = 38;
const MOVE_THRESHOLD = 7;

/** Single shared rail: slide and question cards use identical drag, keyboard, touch and delete behavior. */
export function StudioRailList({
  items, selectedIndex, onSelect, onReorder, onDelete,
  itemLabel = "slide", minimumItems = 0,
}) {
  const helpId = useId();
  const listRef = useRef(null);
  const sessionRef = useRef(null);
  const suppressClickRef = useRef(false);
  const [dragPosition, setDragPosition] = useState(null);
  const [announcement, setAnnouncement] = useState("");
  const count = items.length;

  useEffect(() => {
    if (sessionRef.current?.active) return;
    listRef.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [selectedIndex]);

  const clearSession = useCallback(() => {
    const session = sessionRef.current;
    if (!session) return;
    window.clearTimeout(session.timer);
    if (session.frame !== null) window.cancelAnimationFrame(session.frame);
    sessionRef.current = null;
    setDragPosition(null);
    if (session.surface.hasPointerCapture?.(session.pointerId)) {
      session.surface.releasePointerCapture(session.pointerId);
    }
  }, []);

  useEffect(() => () => {
    const session = sessionRef.current;
    if (!session) return;
    window.clearTimeout(session.timer);
    if (session.frame !== null) window.cancelAnimationFrame(session.frame);
    sessionRef.current = null;
  }, []);

  const setDropSlot = useCallback((x, y) => {
    const session = sessionRef.current;
    const list = listRef.current;
    if (!session?.active || !list) return;
    const entries = [...list.querySelectorAll(".ps-slide-entry")];
    const horizontal = getComputedStyle(list).display === "flex";
    const value = horizontal ? x : y;
    let slot = entries.length;
    for (let index = 0; index < entries.length; index += 1) {
      const bounds = entries[index].getBoundingClientRect();
      const midpoint = horizontal ? bounds.left + bounds.width / 2 : bounds.top + bounds.height / 2;
      if (value < midpoint) { slot = index; break; }
    }
    if (slot !== session.slot) {
      session.slot = slot;
      setDragPosition({ from: session.from, slot });
    }
  }, []);

  const scrollWhileDragging = useCallback(() => {
    const session = sessionRef.current;
    const list = listRef.current;
    if (!session?.active || !list) return;
    const box = list.getBoundingClientRect();
    const horizontal = getComputedStyle(list).display === "flex";
    const cursor = horizontal ? session.x : session.y;
    const start = horizontal ? box.left : box.top;
    const end = horizontal ? box.right : box.bottom;
    const available = horizontal ? list.scrollWidth > list.clientWidth : list.scrollHeight > list.clientHeight;
    if (available && cursor >= start - EDGE_SIZE && cursor <= end + EDGE_SIZE) {
      const direction = cursor < start + EDGE_SIZE ? -1 : cursor > end - EDGE_SIZE ? 1 : 0;
      if (direction) {
        if (horizontal) list.scrollLeft += 12 * direction;
        else list.scrollTop += 12 * direction;
        setDropSlot(session.x, session.y);
      }
    }
    session.frame = window.requestAnimationFrame(scrollWhileDragging);
  }, [setDropSlot]);

  const beginDragging = useCallback(() => {
    const session = sessionRef.current;
    if (!session || session.active || session.scrolling) return;
    session.active = true;
    session.slot = session.from;
    setDragPosition({ from: session.from, slot: session.from });
    setDropSlot(session.x, session.y);
    session.frame = window.requestAnimationFrame(scrollWhileDragging);
  }, [scrollWhileDragging, setDropSlot]);

  const pointerDown = (index, event) => {
    if (sessionRef.current || !event.isPrimary || (event.pointerType === "mouse" && event.button !== 0)) return;
    const surface = event.currentTarget;
    sessionRef.current = {
      from: index, itemId: items[index].id, pointerId: event.pointerId, surface,
      pointerType: event.pointerType, originX: event.clientX, originY: event.clientY,
      x: event.clientX, y: event.clientY, slot: index,
      timer: null, frame: null, active: false, scrolling: false,
    };
    surface.setPointerCapture(event.pointerId);
    if (event.pointerType !== "mouse") {
      sessionRef.current.timer = window.setTimeout(beginDragging, TOUCH_HOLD_MS);
    }
  };

  const pointerMove = (event) => {
    const session = sessionRef.current;
    if (!session || session.pointerId !== event.pointerId) return;
    const deltaX = event.clientX - session.x;
    const deltaY = event.clientY - session.y;
    session.x = event.clientX;
    session.y = event.clientY;
    const distance = Math.hypot(session.x - session.originX, session.y - session.originY);

    if (!session.active && session.pointerType === "mouse" && distance > 4) beginDragging();
    if (!session.active && session.pointerType !== "mouse" && distance > MOVE_THRESHOLD) {
      // Before a touch hold completes, swiping still scrolls the slide rail.
      session.scrolling = true;
      window.clearTimeout(session.timer);
    }
    if (session.scrolling) {
      const list = listRef.current;
      if (list) {
        if (getComputedStyle(list).display === "flex") list.scrollLeft -= deltaX;
        else list.scrollTop -= deltaY;
      }
      event.preventDefault();
      return;
    }
    if (session.active) {
      event.preventDefault();
      setDropSlot(session.x, session.y);
    }
  };

  const pointerUp = (event) => {
    const session = sessionRef.current;
    if (!session || session.pointerId !== event.pointerId) return;
    const to = session.active ? slotToIndex(session.from, session.slot, count) : null;
    const from = session.from;
    const label = items[from]?.title || `Untitled ${itemLabel}`;
    if (session.active || session.scrolling) {
      // Browsers dispatch click after pointerup; don't open a slide after a gesture.
      suppressClickRef.current = true;
      window.setTimeout(() => { suppressClickRef.current = false; }, 0);
    }
    clearSession();
    if (to !== null && from !== to && items[from]?.id === session.itemId) {
      onReorder(from, to);
      setAnnouncement(`Moved ${itemLabel} ${label} to position ${to + 1} of ${count}.`);
    }
  };

  const pointerCancel = (event) => {
    if (sessionRef.current?.pointerId === event.pointerId) clearSession();
  };

  const moveByKeyboard = (index, event) => {
    if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const keys = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 };
    const offset = keys[event.key];
    const to = event.key === "Home" ? 0 : event.key === "End" ? count - 1
      : offset === undefined ? null : index + offset;
    if (to === null) return;
    event.preventDefault();
    if (to < 0 || to >= count || to === index) return;
    onReorder(index, to);
    setAnnouncement(`Moved ${itemLabel} ${items[index].title || `Untitled ${itemLabel}`} to position ${to + 1} of ${count}.`);
  };

  const marker = dragPosition && slotToIndex(dragPosition.from, dragPosition.slot, count) !== dragPosition.from
    ? dragPosition.slot : null;

  return (
    <>
      <p id={helpId} className="ps-visually-hidden">Click to edit an item. Drag its whole card to reorder. On touchscreens, hold then drag; swipe to scroll. Keyboard: Alt with arrow keys, Home or End.</p>
      <div className="ps-slide-list" ref={listRef}>
        {items.map((entry, index) => (
          <div key={entry.id} className={`ps-slide-entry${dragPosition?.from === index ? " ps-slide-dragging" : ""}${marker === index ? " ps-drop-before" : ""}${marker === count && index === count - 1 ? " ps-drop-after" : ""}`}>
            <button type="button" aria-current={selectedIndex === index ? "true" : undefined}
              aria-describedby={helpId}
              aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown Alt+ArrowLeft Alt+ArrowRight Alt+Home Alt+End"
              title="Click to edit. Drag to reorder."
              className={`ps-slide-list-item${selectedIndex === index ? " selected" : ""}`}
              onPointerDown={(event) => pointerDown(index, event)}
              onPointerMove={pointerMove}
              onPointerUp={pointerUp}
              onPointerCancel={pointerCancel}
              onLostPointerCapture={pointerCancel}
              onContextMenu={(event) => event.preventDefault()}
              onKeyDown={(event) => moveByKeyboard(index, event)}
              onClick={(event) => {
                if (event.detail !== 0 && suppressClickRef.current) {
                  event.preventDefault();
                  suppressClickRef.current = false;
                  return;
                }
                onSelect(index);
              }}>
              <span className="ps-slide-index">{String(index + 1).padStart(2, "0")}</span>
              <span className="ps-slide-list-title">{entry.title || `Untitled ${itemLabel}`}</span>
            </button>
            <button type="button" className="ps-slide-delete"
              onClick={() => onDelete(index)} disabled={count <= minimumItems}
              aria-label={`Delete ${itemLabel} ${index + 1}: ${entry.title || `Untitled ${itemLabel}`}`}
              title={count <= minimumItems ? `Keep at least ${minimumItems} ${itemLabel}${minimumItems === 1 ? "" : "s"}` : `Delete ${itemLabel}`}>
              <Trash2 size={15} aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>
      <span className="ps-visually-hidden" role="status" aria-live="polite" aria-atomic="true">{announcement}</span>
    </>
  );
}
