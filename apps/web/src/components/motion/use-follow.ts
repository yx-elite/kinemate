"use client";

import type { PreviewHandle, SeeTarget } from "@kinemate/viewer";
import { type RefObject, useEffect, useEffectEvent, useRef } from "react";
import type { ChatItem } from "./chat-items";

/** The camera moves at most this often, so it never jumps about while Kinora reads quickly. */
export const FOLLOW_EVERY_MS = 1500;
/** After you move the camera yourself, it stays yours this long. */
export const YOURS_FOR_MS = 10_000;

type Look = Extract<ChatItem, { kind: "tool" }>;

/** What a tool use looks at, in the view's terms: its parts, or its space in metres. */
function targetOf(look: Look): SeeTarget | null {
  if (look.paths.length > 0) return { paths: look.paths };
  if (look.box) return { low: look.box[0].map((mm) => mm / 1000), high: look.box[1].map((mm) => mm / 1000) };
  return null;
}

/**
 * Glides the camera to what a tool use looks at: its parts, or its space, given in mm. With `see`,
 * the parts in front of it turn see-through once the camera rests; without, they are solid. `gentle`
 * when Kinora moves the camera, not you: it glides slower, easing in and out.
 */
export function showLook(view: PreviewHandle | null, look: Look, { see, gentle = false }: { see: boolean; gentle?: boolean }) {
  const target = targetOf(look);
  if (!view || !target) return;
  if ("paths" in target) view.fitParts(target.paths, gentle);
  else view.fitBox(target.low, target.high, gentle);
  view.seeThrough(see ? target : null);
}

/** Whether `target` is the stage's 3D view, where a press or a wheel moves the camera: not the one in a dialog, such as Share. */
const onView = (target: EventTarget | null) => target instanceof Element && target.closest('[role="img"][data-state]') !== null && target.closest('[role="dialog"]') === null;

/**
 * The camera follows what Kinora looks at, `look`, while `on`: it glides there at most once every
 * 1.5 s, and the newest look wins. Never while you drag the model, and not for 10 s after you moved
 * the camera yourself. Then it catches up with the newest look. With `see`, the parts in front of
 * what it shows turn see-through. They turn solid again once there is nothing to follow.
 */
export function useFollow(view: RefObject<PreviewHandle | null>, look: Look | undefined, on: boolean, see: boolean) {
  // Never yet: 0 would be the moment the page loaded, and hold the camera for its first 10 s.
  const moved = useRef(-Infinity);
  const touched = useRef(-Infinity);
  const dragging = useRef(false);
  const shown = useRef<Look | undefined>(undefined);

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
    if (!on || !look || shown.current?.key === look.key) return 0;
    const now = performance.now();
    const wait = Math.max(moved.current + FOLLOW_EVERY_MS - now, touched.current + YOURS_FOR_MS - now, dragging.current ? FOLLOW_EVERY_MS : 0);
    if (wait > 0) return wait;
    shown.current = look;
    moved.current = now;
    showLook(view.current, look, { see, gentle: true });
    return 0;
  });

  // Nothing to follow, or the switch turned off: every part is solid again. Turned back on, the
  // parts in front of what the camera shows turn see-through again.
  const following = on && look !== undefined;
  useEffect(() => {
    const target = following && see && shown.current ? targetOf(shown.current) : null;
    view.current?.seeThrough(target);
  }, [following, see, view]);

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
