"use client";

import type { PreviewHandle } from "@kinemate/viewer";
import { type RefObject, useEffect, useEffectEvent, useRef } from "react";
import type { ChatItem } from "./chat-items";

/** The camera moves at most this often, so it never jumps about while Kinora reads quickly. */
export const FOLLOW_EVERY_MS = 1500;
/** After you move the camera yourself, it stays yours this long. */
export const YOURS_FOR_MS = 10_000;

type Look = Extract<ChatItem, { kind: "tool" }>;

/** Glides the camera to what a tool use looks at: its parts, or its space, given in mm. */
export function showLook(view: PreviewHandle | null, look: Look) {
  if (look.paths.length > 0) view?.fitParts(look.paths);
  else if (look.box) view?.fitBox(look.box[0].map((mm) => mm / 1000), look.box[1].map((mm) => mm / 1000));
}

/** Whether `target` is the 3D view, where a press or a wheel moves the camera. */
const onView = (target: EventTarget | null) => target instanceof Element && target.closest('[role="img"][aria-label^="3D preview"]') !== null;

/**
 * The camera follows what Kinora looks at, `look`, while `on`: it glides there at most once every
 * 1.5 s, and the newest look wins. Never while you drag the model, and not for 10 s after you moved
 * the camera yourself. Then it catches up with the newest look.
 */
export function useFollow(view: RefObject<PreviewHandle | null>, look: Look | undefined, on: boolean) {
  // Never yet: 0 would be the moment the page loaded, and hold the camera for its first 10 s.
  const moved = useRef(-Infinity);
  const touched = useRef(-Infinity);
  const dragging = useRef(false);
  const shown = useRef<string | undefined>(undefined);

  useEffect(() => {
    const press = (event: PointerEvent) => {
      if (!onView(event.target)) return;
      dragging.current = true;
      touched.current = performance.now();
    };
    const release = () => {
      if (!dragging.current) return;
      dragging.current = false;
      touched.current = performance.now();
    };
    const wheel = (event: WheelEvent) => {
      if (onView(event.target)) touched.current = performance.now();
    };
    window.addEventListener("pointerdown", press, true);
    window.addEventListener("pointerup", release, true);
    window.addEventListener("pointercancel", release, true);
    window.addEventListener("wheel", wheel, { capture: true, passive: true });
    return () => {
      window.removeEventListener("pointerdown", press, true);
      window.removeEventListener("pointerup", release, true);
      window.removeEventListener("pointercancel", release, true);
      window.removeEventListener("wheel", wheel, true);
    };
  }, []);

  /** Moves to the newest look now if it may, or says how long until it may. */
  const tryShow = useEffectEvent((): number => {
    if (!on || !look || shown.current === look.key) return 0;
    const now = performance.now();
    const wait = Math.max(moved.current + FOLLOW_EVERY_MS - now, touched.current + YOURS_FOR_MS - now, dragging.current ? FOLLOW_EVERY_MS : 0);
    if (wait > 0) return wait;
    shown.current = look.key;
    moved.current = now;
    showLook(view.current, look);
    return 0;
  });

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const again = () => {
      const wait = tryShow();
      if (wait > 0) timer = setTimeout(again, wait);
    };
    again();
    return () => clearTimeout(timer);
  }, [look?.key, on]);
}
