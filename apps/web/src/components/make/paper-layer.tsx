"use client";

import type { MakeHandle } from "@kinemate/viewer";
import { type ReactNode, type RefObject, useEffect, useEffectEvent, useImperativeHandle, useLayoutEffect, useRef } from "react";
import { lessMotion } from "@/lib/glide";
import type { Paper } from "./film-preview";
import { AT_HOME, between, isHome, kept, type PaperView, zoomed } from "./paper-view";

/** Where the 0 of the top view stands on the page, and how big a mm is, before you move or zoom it. */
export type Place = { x: number; y: number; scale: number };
export type PaperHandle = { /** Back to where the whole drawing shows. */ home(): void };

/** From this many pixels on a press is a drag, and no click on a part. */
const DRAGS = 4;
/** One step of a mouse wheel zooms by this much of a pixel, and a pinch on a trackpad more. */
const WHEEL = { turn: 0.0016, pinch: 0.01 };
/** How long it glides home, in ms. */
const GLIDES = 420;

/**
 * The sheet the plan's drawing stands on. You move it with a drag and zoom it with the wheel or two fingers, and the floor grid of the 3D view under it
 * goes with it, in the same picture. `children` gets what it calls with where the drawing stands, whenever that changes.
 * `onMoved` hears that you have moved it, and that it is home again.
 */
export function PaperLayer({ ref, element, view, paper, onMoved, children }: { ref: RefObject<PaperHandle | null>; /** The layer itself. */ element: RefObject<HTMLDivElement | null>; view: RefObject<MakeHandle | null>; paper: Paper; onMoved: (moved: boolean) => void; children: (onPlace: (place: Place) => void) => ReactNode }) {
  const sheet = useRef<HTMLDivElement>(null);
  const seen = useRef<PaperView>(AT_HOME);
  const place = useRef<Place | null>(null);
  const moved = useRef(false);
  const gliding = useRef(0);

  const tell = () => {
    const { x, y, zoom } = seen.current;
    if (place.current) view.current?.paperAt(x + place.current.x * zoom, y + place.current.y * zoom, place.current.scale * zoom);
  };
  const stand = (next: PaperView) => {
    seen.current = next;
    const home = isHome(next);
    const { style } = sheet.current!;
    style.transform = home ? "" : `translate(${next.x}px, ${next.y}px) scale(${next.zoom})`;
    // Its lines stay as thin as they are.
    style.setProperty("--zoom", String(next.zoom));
    tell();
    if (moved.current !== home) return;
    moved.current = !home;
    onMoved(!home);
  };
  const goes = (to: PaperView, glides: boolean) => {
    cancelAnimationFrame(gliding.current);
    if (!glides || lessMotion()) return stand(to);
    const from = seen.current;
    const began = performance.now();
    gliding.current = requestAnimationFrame(function next(now) {
      const share = Math.min(1, Math.max(0, now - began) / GLIDES);
      stand(share === 1 ? to : between(from, to, 1 - (1 - share) ** 3));
      if (share < 1) gliding.current = requestAnimationFrame(next);
    });
  };
  const home = useEffectEvent(() => goes(AT_HOME, true));
  useImperativeHandle(ref, () => ({ home: () => goes(AT_HOME, true) }));
  useEffect(() => () => cancelAnimationFrame(gliding.current), []);

  const wheel = useEffectEvent((event: WheelEvent) => {
    event.preventDefault();
    const { left, top } = element.current!.getBoundingClientRect();
    // Some wheels count in lines.
    const turn = event.deltaY * (event.deltaMode === 1 ? 16 : 1);
    goes(kept(zoomed(seen.current, Math.exp(-turn * (event.ctrlKey ? WHEEL.pinch : WHEEL.turn)), event.clientX - left, event.clientY - top), paper), false);
  });
  /** The fingers on it, by their ids, and the press that isn't a drag yet. */
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const drags = useRef(false);
  const press = useEffectEvent((event: PointerEvent) => {
    if (event.button === 2) return;
    if (fingers.current.size === 0) drags.current = false;
    fingers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
  });
  const move = useEffectEvent((event: PointerEvent) => {
    const before = fingers.current.get(event.pointerId);
    if (!before) return;
    const now = { x: event.clientX, y: event.clientY };
    if (!drags.current && Math.hypot(now.x - before.x, now.y - before.y) < DRAGS) return;
    if (!drags.current) element.current!.setPointerCapture(event.pointerId);
    drags.current = true;
    const other = [...fingers.current].find(([id]) => id !== event.pointerId)?.[1];
    fingers.current.set(event.pointerId, now);
    let next: PaperView = { ...seen.current };
    if (other) {
      const { left, top } = element.current!.getBoundingClientRect();
      const long = (one: typeof now) => Math.hypot(one.x - other.x, one.y - other.y) || 1;
      next = zoomed(next, long(now) / long(before), (now.x + other.x) / 2 - left, (now.y + other.y) / 2 - top);
    }
    // Two fingers move it by what their middle moves.
    const share = other ? 0.5 : 1;
    goes(kept({ ...next, x: next.x + (now.x - before.x) * share, y: next.y + (now.y - before.y) * share }, paper), false);
  });
  const lift = useEffectEvent((event: PointerEvent) => void fingers.current.delete(event.pointerId));
  useEffect(() => {
    const own = element.current!;
    const stop = new AbortController();
    const { signal } = stop;
    own.addEventListener("wheel", wheel, { passive: false, signal });
    own.addEventListener("pointerdown", press, { signal });
    own.addEventListener("pointermove", move, { signal });
    for (const end of ["pointerup", "pointercancel"] as const) own.addEventListener(end, lift, { signal });
    // The click that ends a drag chooses nothing.
    own.addEventListener("click", (event) => drags.current && (event.stopPropagation(), (drags.current = false)), { capture: true, signal });
    own.addEventListener("dblclick", () => home(), { signal });
    return () => stop.abort();
  }, [element]);
  // A new one on the page is at home, whatever the last one was.
  const gone = useEffectEvent(() => void (moved.current && onMoved(false)));
  useLayoutEffect(() => () => gone(), []);

  return (
    <div ref={element} className="paper-layer absolute inset-0">
      <div ref={sheet} className="absolute inset-0 origin-top-left">
        {children((next) => {
          place.current = next;
          tell();
        })}
      </div>
    </div>
  );
}
