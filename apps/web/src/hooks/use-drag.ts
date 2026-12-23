import { type PointerEvent, useEffect, useRef } from "react";

/** How far, in pixels, the pointer goes before a press becomes a drag. */
const DRAG_AFTER = 3;

/**
 * Drags something, such as a bar of the timeline. `grab` starts it from the thing's own press, with what
 * is held; `drag` then hears how far the pointer went from there, in pixels, and `drop` when you let go of
 * what you moved. With `sideways`, only a pull to a side starts a drag. The window hears a drag to its end,
 * wherever you let go: a bar whose row moves loses the pointer on the way. `cutShort` hears of one that
 * ends without a drop, because the thing leaves the page or another finger grabs something.
 */
export function useDrag<T>(drag: (held: T, dx: number, dy: number) => void, drop: (held: T) => void, { sideways = false, cutShort }: { sideways?: boolean; cutShort?: () => void } = {}) {
  const latest = useRef({ drag, drop, cutShort });
  useEffect(() => {
    latest.current = { drag, drop, cutShort };
  });
  const letGo = useRef<() => void>(undefined);
  const cut = () => {
    if (!letGo.current) return;
    letGo.current();
    latest.current.cutShort?.();
  };
  useEffect(() => cut, []);
  return function grab(event: PointerEvent<HTMLElement>, held: T) {
    event.currentTarget.setPointerCapture(event.pointerId);
    const { pointerId, clientX: x, clientY: y } = event;
    let moved = false;
    const move = (now: globalThis.PointerEvent) => {
      if (now.pointerId !== pointerId) return;
      const [dx, dy] = [now.clientX - x, now.clientY - y];
      if (!moved && Math.hypot(dx, sideways ? 0 : dy) < DRAG_AFTER) return;
      moved = true;
      latest.current.drag(held, dx, dy);
    };
    const end = (ended: globalThis.PointerEvent) => {
      if (ended.pointerId !== pointerId) return;
      letGo.current?.();
      if (moved) latest.current.drop(held);
    };
    cut();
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
