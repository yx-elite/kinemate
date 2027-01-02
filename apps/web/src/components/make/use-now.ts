"use client";

import { useSyncExternalStore } from "react";

/** A value that changes with each picture, such as the moment something plays at. Only what shows it is drawn again, and never the page around it. */
export type Now<T> = { now: () => T; set: (value: T) => void; hear: (run: () => void) => () => void };

export function createNow<T>(value: T): Now<T> {
  const all = new Set<() => void>();
  return {
    now: () => value,
    set: (next) => {
      if (Object.is(next, value)) return;
      value = next;
      for (const run of all) run();
    },
    hear: (run) => {
      all.add(run);
      return () => void all.delete(run);
    },
  };
}

/** What `of` is right now. It draws the component again with each change, so keep the component small. */
export const useNow = <T,>(of: Now<T>): T => useSyncExternalStore(of.hear, of.now, of.now);
