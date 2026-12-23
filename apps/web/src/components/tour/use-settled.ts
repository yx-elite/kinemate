import type { TourShot } from "@kinemate/schema";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { TourSet } from "./tour-set";

type Shots = readonly TourShot[];
/** What a settled tour hangs on: a change of any of it settles the tour anew. */
type From = { made: Shots; settle: TourSet["settle"]; shape?: string };
const sameFrom = <T extends From>(a: T | null, b: From): a is T => a !== null && a.made === b.made && a.settle === b.settle && a.shape === b.shape;

/** Runs `run` in a turn of its own, right after this one. */
function next(run: () => void) {
  const timer = setTimeout(run);
  return () => clearTimeout(timer);
}

/** The shots the 3D view looked along so far, by their id, for those who watch them: each one's picture can be drawn before the whole tour is known. */
function lookedStore() {
  const looked = new Map<string, TourShot>();
  const watchers = new Set<() => void>();
  const tell = () => {
    for (const watcher of watchers) watcher();
  };
  return {
    of: (id: string) => looked.get(id),
    watch(watcher: () => void) {
      watchers.add(watcher);
      return () => void watchers.delete(watcher);
    },
    put(shot: TourShot) {
      looked.set(shot.id, shot);
      tell();
    },
    clear() {
      looked.clear();
      tell();
    },
  };
}
type Looked = ReturnType<typeof lookedStore>;

/** The shot `id` as the 3D view settled it so far, or undefined until it looked along it. */
export const useLooked = ({ watch, of }: Looked, id: string): TourShot | undefined =>
  useSyncExternalStore(
    watch,
    () => of(id),
    () => undefined,
  );

/**
 * The tour `made` by Kinemate, once the 3D view looked along it (`settle`), while `on`. It takes the
 * view about a second on a big machine, so it goes one shot at a time with room for the page to draw in
 * between. `shape` is the picture's: another one settles the tour anew. `soon` says when each step may
 * go: right after the one before, or when nothing moves on the page.
 */
export function useSettled(made: Shots, settle: TourSet["settle"], on: boolean, { shape, soon = next }: { shape?: string; soon?: (run: () => void) => () => void } = {}) {
  const [settled, setSettled] = useState<(From & { shots: Shots }) | null>(null);
  const work = useRef<(From & { steps: ReturnType<TourSet["settle"]> }) | null>(null);
  // `settle` is a new one once the 3D view measured the moving things, and the tour looks at where they stand.
  const done = sameFrom(settled, { made, settle, shape });
  /** Whether someone looks at the tour now, so its steps wait for nothing. */
  const [rushed, setRushed] = useState(false);
  const wait = rushed ? next : soon;
  const [looked] = useState(lookedStore);
  /** Takes one step of the work, and gives the tour with the last one. */
  const step = useCallback((): Shots | undefined => {
    const from = { made, settle, shape };
    if (!sameFrom(work.current, from)) {
      work.current = { ...from, steps: settle(made) };
      looked.clear();
    }
    const next = work.current!.steps.next();
    if (!next.done) return void (next.value && looked.put(next.value));
    work.current = null;
    // Without a 3D view there is nothing to look along: the tour stays, and is settled once there is one.
    if (next.value) setSettled({ ...from, shots: next.value });
    return next.value ?? made;
  }, [made, settle, shape, looked]);
  useEffect(() => {
    if (!on || done) return;
    let stop = wait(function go() {
      if (!step()) stop = wait(go);
    });
    return () => stop();
  }, [on, done, step, wait]);
  return {
    /** The tour, settled or not yet. */
    shots: done ? settled.shots : made,
    done,
    /** Its shots, each as soon as it is looked along. */
    looked,
    /** Has the steps go one right after the other while `on`, as someone looks at the tour. */
    rush: setRushed,
    /** The settled tour, now: takes every step that is left at once. */
    now(): Shots {
      if (done) return settled.shots;
      let shots = step();
      while (!shots) shots = step();
      return shots;
    },
  };
}
