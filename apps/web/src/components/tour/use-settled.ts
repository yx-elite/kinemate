import type { TourShot } from "@kinemate/schema";
import { useCallback, useEffect, useRef, useState } from "react";
import type { TourSet } from "./tour-set";

type Shots = readonly TourShot[];
/** What a settled tour hangs on: a change of any of it settles the tour anew. */
type From = { made: Shots; settle: TourSet["settle"]; shape?: string };
const sameFrom = <T extends From>(a: T | null, b: From): a is T => a !== null && a.made === b.made && a.settle === b.settle && a.shape === b.shape;

/**
 * The tour `made` by Kinemate, once the 3D view looked along it (`settle`), while `on`. It takes the
 * view about a second on a big machine, so it goes one shot at a time with room for the page to draw in
 * between. `shape` is the picture's: another one settles the tour anew.
 */
export function useSettled(made: Shots, settle: TourSet["settle"], on: boolean, shape?: string) {
  const [settled, setSettled] = useState<(From & { shots: Shots }) | null>(null);
  const work = useRef<(From & { steps: ReturnType<TourSet["settle"]> }) | null>(null);
  // `settle` is a new one once the 3D view measured the moving things, and the tour looks at where they stand.
  const done = sameFrom(settled, { made, settle, shape });
  /** Takes one step of the work, and gives the tour with the last one. */
  const step = useCallback((): Shots | undefined => {
    const from = { made, settle, shape };
    if (!sameFrom(work.current, from)) work.current = { ...from, steps: settle(made) };
    const next = work.current!.steps.next();
    if (!next.done) return undefined;
    work.current = null;
    // Without a 3D view there is nothing to look along: the tour stays, and is settled once there is one.
    if (next.value) setSettled({ ...from, shots: next.value });
    return next.value ?? made;
  }, [made, settle, shape]);
  useEffect(() => {
    if (!on || done) return;
    let timer = setTimeout(function go() {
      if (!step()) timer = setTimeout(go);
    });
    return () => clearTimeout(timer);
  }, [on, done, step]);
  return {
    /** The tour, settled or not yet. */
    shots: done ? settled.shots : made,
    done,
    /** The settled tour, now: takes every step that is left at once. */
    now(): Shots {
      if (done) return settled.shots;
      let shots = step();
      while (!shots) shots = step();
      return shots;
    },
  };
}
