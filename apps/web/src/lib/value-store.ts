import { useSyncExternalStore } from "react";

/**
 * A value that changes too often for React state, such as what the film shows while it plays, or that
 * hardly anybody draws: only those who watch it are drawn again.
 */
export function valueStore<T>(first: T, same: (a: T, b: T) => boolean = Object.is) {
  let value = first;
  const watchers = new Set<() => void>();
  return {
    first,
    now: () => value,
    watch(watcher: () => void) {
      watchers.add(watcher);
      return () => void watchers.delete(watcher);
    },
    put(next: T) {
      if (same(value, next)) return;
      value = next;
      for (const watcher of watchers) watcher();
    },
  };
}
export type ValueStore<T> = ReturnType<typeof valueStore<T>>;

/** What `pick` takes of the store's value: only the one who asks is drawn again, once that changes. */
export const useStored = <T, P extends string | number | boolean | null>({ watch, now, first }: ValueStore<T>, pick: (value: T) => P): P =>
  useSyncExternalStore(
    watch,
    () => pick(now()),
    () => pick(first),
  );
