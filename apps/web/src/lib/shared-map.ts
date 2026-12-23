import { useSyncExternalStore } from "react";

/**
 * Values by key that every part of the page shares, and that outlive a page: what was read once shows at once the next time.
 * Its hooks are named `useValue` and `useWith`: the React Compiler takes a plain `use` for no hook, and skips calls to it.
 */
export function sharedMap<Value>() {
  const values = new Map<string, Value>();
  const watchers = new Set<() => void>();
  const tell = () => {
    for (const hear of watchers) hear();
  };
  const watch = (hear: () => void) => {
    watchers.add(hear);
    return () => void watchers.delete(hear);
  };
  return {
    get: (key: string) => values.get(key),
    set(key: string, value: Value) {
      values.set(key, value);
      tell();
    },
    tell,
    /** The value under `key`, drawn again when it changes. Undefined until there is one, and in the first HTML. */
    useValue: (key: string): Value | undefined => useSyncExternalStore(watch, () => values.get(key), () => undefined),
    /** Something worked out of the values, such as which one is next: a text, a number or a value itself, so it is the same while nothing changed. */
    useWith: <T,>(pick: () => T, first: T): T => useSyncExternalStore(watch, pick, () => first),
  };
}
