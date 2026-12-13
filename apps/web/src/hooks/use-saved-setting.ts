import { useRef, useState } from "react";

/**
 * Settings that show at once and are saved by `save`. Saves go one after another, in the order they
 * were made, and a failed one puts back what it changed and says why in `error`. `value` and
 * `setValue` are the settings as the page shows them.
 */
export function useSavedSetting<T extends object>(value: T, setValue: (update: (now: T) => T) => void, save: (change: Partial<T>) => Promise<unknown>) {
  const [error, setError] = useState<string>();
  const sending = useRef<Promise<unknown>>(Promise.resolve());
  const change = (change: Partial<T>) => {
    const before = Object.fromEntries(Object.keys(change).map((key) => [key, value[key as keyof T]])) as Partial<T>;
    setValue((now) => ({ ...now, ...change }));
    setError(undefined);
    const sent = sending.current.then(() => save(change));
    sending.current = sent.catch(() => undefined);
    sent.catch((failure: Error) => {
      setValue((now) => ({ ...now, ...before }));
      setError(`Not saved. ${failure.message}`);
    });
  };
  return { change, error, setError };
}
