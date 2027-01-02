"use client";

import { isSmall, type Resolved } from "@kinemate/make";
import type { MakeState } from "@kinemate/schema";
import type { MakeBuild, MakeShownPart } from "@kinemate/viewer";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { type Change, leavesAt, type Live, nextLive, type Seen, settled, stillAt } from "./live";
import type { Folding } from "./use-fold";

/** The clock of the live run, in seconds. */
export const clock = () => performance.now() / 1000;

/** One that nobody has made yet is an outline, and beats for nobody: the cursor shows where Kinora works. */
const quiet = new WeakMap<MakeShownPart, MakeShownPart>();
function quietOf(part: MakeShownPart): MakeShownPart {
  if (part.state !== "drawing") return part;
  const known = quiet.get(part) ?? { ...part, state: "block" };
  quiet.set(part, known);
  return known;
}

/** A part as it was, shown until `until` while it is on its way out. */
type Held = { part: MakeShownPart; until: number };
type Shown = { live: Live | null; held: ReadonlyMap<string, Held>; parts: readonly MakeShownPart[] };
const NOTHING: Shown = { live: null, held: new Map(), parts: [] };

const still = ({ live, held }: Shown) => held.size === 0 && !live?.entries.size;

/** The parts of `was` that are still on their way out: the old ones are shown until they are. */
function heldOf(was: Shown, live: Live, now: number): ReadonlyMap<string, Held> {
  const leaves = leavesAt(live, now);
  const held = new Map([...was.held].filter(([, { until }]) => until > now));
  if (leaves.size === 0) return held;
  for (const part of was.parts) {
    if (held.has(part.id)) continue;
    const outs = part.copies.flatMap(({ id }) => (leaves.has(id) ? [live.entries.get(id)!.out!.hidden] : []));
    if (outs.length > 0) held.set(part.id, { part, until: Math.max(...outs) });
  }
  return held;
}

/**
 * How the parts come in while Kinora makes them (`on`): the draft turns into outlines, and each part slides in from the moment its real shape is there. One that
 * changes slides out the same way and comes back changed. `states` says how far each is. It never holds anything up: a page that just came, or one that looked
 * away, shows what there is at once. `held` while something else has the 3D view.
 */
export function useLive({ machine, parts, states, on, change, held, folding }: { machine: Resolved | null; parts: readonly MakeShownPart[]; states: MakeState["parts"]; on: boolean; change: Change; /** The drawing folds, or the replay plays, and shows the parts itself. */ held: boolean; folding: Folding }) {
  const [shown, setShown] = useState(NOTHING);
  const was = useRef(NOTHING);
  useLayoutEffect(() => {
    const now = clock();
    const before = machine && was.current.live && settled(was.current.live, now);
    const little = new Set((machine?.parts ?? []).filter(isSmall).map(({ id }) => id));
    const seen = new Map<string, Seen>();
    for (const part of machine ? parts : [])
      for (const { id, place } of part.copies) {
        // Its shape may still be on its way to the page, though it was there before.
        const real = part.state === "ready" || (states[part.id]?.state === "ready" && (!before || before.seen.get(id)?.stands === "real"));
        const shape = part.mesh ?? before?.seen.get(id)?.shape;
        seen.set(id, { stands: real ? "real" : on && part.state !== "fault" ? "outline" : "block", place: place as Seen["place"], shape, small: little.has(part.id) });
      }
    const live = machine && seen.size > 0 ? nextLive(before, machine, seen, change, now) : null;
    was.current = live ? { live, held: heldOf(was.current, live, now), parts } : NOTHING;
    // While nothing is on its way the page has nothing to draw anew.
    const next = was.current;
    setShown((shown) => (still(next) && still(shown) ? shown : next));
  }, [machine, parts, states, on, change]);

  const { live } = shown;
  const build = useMemo((): MakeBuild | null => (live && live.entries.size > 0 ? { entries: [...live.entries.values()], long: Infinity, reach: null, live: true } : null), [live]);
  useEffect(() => {
    if (!live || !build || held) return;
    const end = stillAt(live);
    let frame = 0;
    const next = () => {
      const now = clock();
      folding.show(folding.at.current, now);
      const out = [...shown.held].some(([, { until }]) => now >= until);
      if (out || (now >= end && settled(live, now).entries.size < live.entries.size)) {
        was.current = { ...was.current, live: now >= end ? settled(live, now) : live, held: new Map([...shown.held].filter(([, { until }]) => now < until)) };
        setShown(was.current);
      } else if (now < end) frame = requestAnimationFrame(next);
    };
    next();
    return () => cancelAnimationFrame(frame);
  }, [live, shown, build, held, folding]);

  const seen = useMemo(() => {
    const now = on ? parts.map(quietOf) : parts;
    if (shown.held.size === 0) return now;
    const ids = new Set(parts.map(({ id }) => id));
    return [...now.map((part) => shown.held.get(part.id)?.part ?? part), ...[...shown.held.values()].flatMap(({ part }) => (ids.has(part.id) ? [] : [part]))];
  }, [on, parts, shown.held]);
  return { build, parts: seen };
}
