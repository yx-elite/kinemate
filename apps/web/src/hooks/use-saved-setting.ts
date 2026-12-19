import { useRef, useState } from "react";

/**
 * Settings that show at once and are saved by `save`. Saves go one after another, in the order they
 * were made, and a failed one puts back what it changed and says why in `error`, unless a newer
 * change of the same setting came after it: that one stays. `value` and `setValue` are the settings
 * as the page shows them. `sent`, if given, is what is saved instead of `change`, such as only the one
 * entry of a map that changed.
 */
export function useSavedSetting<T extends object>(value: T, setValue: (update: (now: T) => T) => void, save: (change: Partial<T>) => Promise<unknown>) {
  const [error, setError] = useState<string>();
  const sending = useRef<Promise<unknown>>(Promise.resolve());
  // The number of the newest change of each setting, so an older failed save never puts back what a newer one changed.
  const newest = useRef(new Map<string, number>());
  const count = useRef(0);
  const change = (change: Partial<T>, sent: Partial<T> = change) => {
    const number = ++count.current;
    const keys = Object.keys(change);
    for (const key of keys) newest.current.set(key, number);
    const before = Object.fromEntries(keys.map((key) => [key, value[key as keyof T]])) as Partial<T>;
    setValue((now) => ({ ...now, ...change }));
    setError(undefined);
    const saved = sending.current.then(() => save(sent));
    sending.current = saved.catch(() => undefined);
    saved.catch((failure: Error) => {
      const back = Object.fromEntries(Object.entries(before).filter(([key]) => newest.current.get(key) === number));
      setValue((now) => ({ ...now, ...back }));
      setError(`Not saved. ${failure.message}`);
    });
  };
  return { change, error, setError };
}
