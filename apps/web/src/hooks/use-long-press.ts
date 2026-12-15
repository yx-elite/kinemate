import { type MouseEvent, type PointerEvent, useEffect, useRef } from "react";

/** How long a finger stays down, in milliseconds, before the press counts as long. */
const LONG_PRESS = 500;
/** A finger that moves more than this many pixels scrolls or drags instead. */
const STILL_WITHIN = 8;

/**
 * Keeps the lift that ends a long press from reaching the page, so the menu it opened doesn't take
 * it for a tap outside and shut at once. It catches the next lift and its click, or gives up soon,
 * and then `onDone` hears that the press is over.
 */
export function swallowLift(onDone?: () => void) {
  const kinds = ["pointerup", "touchend", "mousedown", "mouseup", "click"] as const;
  const stop = (event: Event) => {
    event.stopPropagation();
    if (event.type === "click") {
      event.preventDefault();
      done();
    }
  };
  const done = () => {
    for (const kind of kinds) window.removeEventListener(kind, stop, true);
    clearTimeout(timer);
    onDone?.();
  };
  for (const kind of kinds) window.addEventListener(kind, stop, true);
  const timer = window.setTimeout(done, 2000);
}

/**
 * A long press with a finger, as a touch screen's right-click: spread the handlers on an element and
 * `onLong` hears where the finger is after it stayed still for half a second. The browser's own menu
 * for that touch, and the tap that ends it, are swallowed, so the press does only one thing. A mouse
 * still opens the same menu with its right button, through `onContextMenu`.
 */
export function useLongPress(onLong: (at: { x: number; y: number }) => void) {
  const held = useRef<{ timer: number; x: number; y: number }>(undefined);
  /** Whether the last touch turned into a long press, until its tap is swallowed. */
  const fired = useRef(false);
  const letGo = () => {
    if (held.current) clearTimeout(held.current.timer);
    held.current = undefined;
  };
  useEffect(() => letGo, []);
  return {
    onPointerDown: (event: PointerEvent) => {
      letGo();
      fired.current = false;
      if (event.pointerType !== "touch" || !event.isPrimary) return;
      const at = { x: event.clientX, y: event.clientY };
      const timer = window.setTimeout(() => {
        held.current = undefined;
        fired.current = true;
        swallowLift(() => {
          fired.current = false;
        });
        onLong(at);
      }, LONG_PRESS);
      held.current = { timer, ...at };
    },
    onPointerMove: (event: PointerEvent) => {
      const from = held.current;
      if (from && Math.hypot(event.clientX - from.x, event.clientY - from.y) > STILL_WITHIN) letGo();
    },
    onPointerUp: letGo,
    onPointerCancel: letGo,
    onClickCapture: (event: MouseEvent) => {
      if (!fired.current) return;
      fired.current = false;
      event.preventDefault();
      event.stopPropagation();
    },
    /** True while a touch is down or just turned into a long press: its own context menu is not wanted. */
    touching: () => held.current !== undefined || fired.current,
  };
}
