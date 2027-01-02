"use client";

import type { layOut, Resolved } from "@kinemate/make";
import { MousePointer2 } from "lucide-react";
import { type Ref, useLayoutEffect, useRef } from "react";
import { AGENT } from "@/lib/agent";
import { EASING_FLUID, lessMotion } from "@/lib/glide";

type Laid = ReturnType<typeof layOut>;
type Part = Resolved["parts"][number];

/** How long it takes to get to one part, and to all the parts of a step at most, in ms. */
const [REACH, MOST] = [300, 1100];
/** When the cursor is at the next part, in ms, with so many of them to go to. A new part comes in as it gets there. */
export const paceOf = (parts: number) => Math.min(REACH, MOST / parts);

/** What of a part she wrote herself. Where it stands follows from the parts under it, so that says nothing about her work. */
const written = ({ name, blocks, features, ports, stock }: Part) => JSON.stringify([name, blocks, features, ports, stock]);
/** The parts a step brought, or else the ones it changed: where the cursor goes, in this order. */
export function drawnIn(was: Resolved | null, now: Resolved): string[] {
  const before = new Map(was?.parts.map((part) => [part.id, part]));
  const fresh = now.parts.filter(({ id }) => !before.has(id));
  return (fresh.length > 0 ? fresh : now.parts.filter((part) => written(part) !== written(before.get(part.id)!))).map(({ id }) => id);
}

/** Her cursor: the arrow and her name. */
export const CursorSign = ({ ref }: { ref?: Ref<HTMLDivElement> }) => (
  <div ref={ref} className="sheet-cursor">
    <MousePointer2 size={18} strokeWidth={1.5} />
    <span>{AGENT}</span>
  </div>
);

/** Kinora's cursor on the sheet. It goes only to parts the last step brought or changed, and rests at the last one while she thinks. */
export function SheetCursor({ machine, laid, left, top, on }: { machine: Resolved; laid: Laid; left: number; top: number; /** The part she says she works on. It comes before the last one she drew. */ on: string | null }) {
  const cursor = useRef<HTMLDivElement>(null);
  const was = useRef<{ machine: Resolved; at: string | null }>(null);
  useLayoutEffect(() => {
    const element = cursor.current!;
    const places = new Map(laid.balloons.map(({ part, to }) => [part, `translate(${Math.round(to[0])}px, ${Math.round(to[1])}px)`]));
    const before = was.current;
    const stops = before?.machine === machine ? [] : drawnIn(before?.machine ?? null, machine).filter((id) => places.has(id));
    const at = (on !== null && places.has(on) ? on : undefined) ?? stops.at(-1) ?? (before?.at && places.has(before.at) ? before.at : ([...places.keys()].at(-1) ?? null));
    was.current = { machine, at };
    // From where it is right now, also in the middle of a move. The first time that is the middle of the sheet, where the logo was.
    const from = before ? getComputedStyle(element).transform : `translate(${Math.round(laid.width / 2)}px, ${Math.round(laid.height / 2)}px)`;
    for (const move of element.getAnimations()) move.cancel();
    if (at) element.style.transform = places.get(at)!;
    if (at && !stops.includes(at) && at !== before?.at) stops.push(at);
    if (stops.length === 0 || lessMotion()) return;
    const pace = paceOf(stops.length);
    element.animate([from, ...stops.map((id) => places.get(id)!)].map((transform) => ({ transform, easing: EASING_FLUID })), { duration: Math.max(REACH, pace * stops.length) });
  }, [machine, laid, on]);
  return (
    <div aria-hidden style={{ left, top }} className="pointer-events-none absolute">
      <CursorSign ref={cursor} />
    </div>
  );
}
