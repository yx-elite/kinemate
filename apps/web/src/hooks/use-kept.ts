import { useSyncExternalStore } from "react";

const watchers = new Set<() => void>();
/** What was kept while storage is off or full, by key, so a choice still works until the page goes. */
const unsaved = new Map<string, string>();

/** The text kept under `key` right now, for code that changes it outside a draw: see `useKept`. */
export function readKept(key: string) {
  try {
    return unsaved.get(key) ?? localStorage.getItem(key);
  } catch {
    return unsaved.get(key) ?? null;
  }
}

/** Keeps `text` under `key`, and tells everything that uses the key. */
export function keep(key: string, text: string) {
  try {
    localStorage.setItem(key, text);
    unsaved.delete(key);
  } catch {
    unsaved.set(key, text);
  }
  for (const tell of watchers) tell();
}

function watch(onChange: () => void) {
  watchers.add(onChange);
  // Another tab of this browser changed it.
  window.addEventListener("storage", onChange);
  return () => {
    watchers.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
}

/**
 * A text this browser keeps under `key`, such as how you left a card, and a way to change it.
 * Everything that uses the same key sees the same text. Null until something is kept, and in the
 * first HTML.
 */
export function useKept(key: string): [string | null, (text: string) => void] {
  const kept = useSyncExternalStore(
    watch,
    () => readKept(key),
    () => null,
  );
  return [kept, (text) => keep(key, text)];
}
