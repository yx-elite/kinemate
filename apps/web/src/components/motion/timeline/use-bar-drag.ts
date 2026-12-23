import { type PointerEvent, useEffect, useRef } from "react";

/** How far, in pixels, the pointer goes before a press on a bar becomes a drag. */
const DRAG_AFTER = 3;

/**
 * Drags a bar of the timeline. `grab` starts it from the bar's own press, with what is held; `drag`
 * then hears how far the pointer went from there, in pixels, and `drop` when you let go of what you
 * moved. The window hears a drag to its end, wherever you let go: a bar whose row moves loses the pointer
 * on the way.
 */
export function useBarDrag<T>(drag: (held: T, dx: number) => void, drop: (held: T) => void) {
  const latest = useRef({ drag, drop });
  useEffect(() => {
    latest.current = { drag, drop };
  });
  const letGo = useRef<() => void>(undefined);
  useEffect(() => () => letGo.current?.(), []);
  return function grab(event: PointerEvent<HTMLElement>, held: T) {
    event.currentTarget.setPointerCapture(event.pointerId);
    const { pointerId, clientX: x } = event;
    let moved = false;
    const move = (now: globalThis.PointerEvent) => {
      if (now.pointerId !== pointerId) return;
      const dx = now.clientX - x;
      if (!moved && Math.abs(dx) < DRAG_AFTER) return;
      moved = true;
      latest.current.drag(held, dx);
    };
    const end = (ended: globalThis.PointerEvent) => {
      if (ended.pointerId !== pointerId) return;
      letGo.current?.();
      if (moved) latest.current.drop(held);
    };
    letGo.current?.();
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
    letGo.current = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      letGo.current = undefined;
    };
  };
}
