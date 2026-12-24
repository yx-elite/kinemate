import { useSyncExternalStore } from "react";

/** The step whose bar is under the pointer, and where that bar stands in the window. */
export type Pointed = { step: string; box: DOMRect };

/** Keeps which bar the pointer is on, outside React: only the card and the lines that show it draw again, never the whole chart. */
export function pointedStore() {
  let now: Pointed | null = null;
  const hearing = new Set<() => void>();
  return {
    get: () => now,
    set(next: Pointed | null) {
      if (next?.step === now?.step) return;
      now = next;
      for (const hear of hearing) hear();
    },
    hear(told: () => void) {
      hearing.add(told);
      return () => void hearing.delete(told);
    },
  };
}
export type PointedStore = ReturnType<typeof pointedStore>;

export const usePointed = (store: PointedStore) => useSyncExternalStore(store.hear, store.get, () => null);
