import { t } from "@kinemate/words";
import { useRef, useState } from "react";
import { same } from "./use-new-saved";

/** One thing a change sets: a setting, or one entry of a map setting such as the model of one AI or one pin. */
type Entry = { key: string; field: string; sub?: string; value: unknown };

/**
 * The saves still on their way, and the value each entry had when it was last saved, so a failed save
 * puts back only what it changed, and only to a value that was really saved. Saves settle in the
 * order they were made, so when one fails, every save still waiting is newer than it.
 */
export function savedEdits() {
  const pending: { number: number; entries: Entry[] }[] = [];
  // The last saved value of each entry that has a save on its way.
  const committed = new Map<string, unknown>();
  let count = 0;
  const waiting = (key: string) => pending.some((edit) => edit.entries.some((entry) => entry.key === key));
  return {
    /** Whether the entry of this key has a save on its way. */
    waiting,
    /** Notes a change before it shows. `now` reads an entry as the page shows it, before the change. */
    start(entries: Entry[], now: (entry: Entry) => unknown) {
      for (const entry of entries) if (!waiting(entry.key)) committed.set(entry.key, now(entry));
      const number = ++count;
      pending.push({ number, entries });
      return number;
    },
    /** A save went through: its values are now the saved ones. */
    saved(number: number) {
      const at = pending.findIndex((edit) => edit.number === number);
      const [edit] = pending.splice(at, 1);
      for (const entry of edit.entries) {
        if (waiting(entry.key)) committed.set(entry.key, entry.value);
        else committed.delete(entry.key);
      }
    },
    /** A save failed: the entries no newer change has set since, with their last saved values to put back. */
    failed(number: number): Entry[] {
      const at = pending.findIndex((edit) => edit.number === number);
      const [edit] = pending.splice(at, 1);
      const back = edit.entries.filter((entry) => !waiting(entry.key)).map((entry) => ({ ...entry, value: committed.get(entry.key) }));
      for (const entry of back) committed.delete(entry.key);
      return back;
    },
  };
}

function entriesOf(change: object, maps: readonly string[]): Entry[] {
  return Object.entries(change).flatMap(([field, value]): Entry[] =>
    maps.includes(field) ? Object.entries(value as object).map(([sub, inner]) => ({ key: `${field}.${sub}`, field, sub, value: inner })) : [{ key: field, field, value }],
  );
}

function read(settings: object, entry: Entry): unknown {
  const value = (settings as Record<string, unknown>)[entry.field];
  return entry.sub === undefined ? value : (value as Record<string, unknown> | undefined)?.[entry.sub];
}

function write<T extends object>(settings: T, entries: Entry[]): T {
  const next = { ...settings } as Record<string, unknown>;
  for (const entry of entries) {
    if (entry.sub === undefined) next[entry.field] = entry.value;
    else {
      const map = { ...(next[entry.field] as Record<string, unknown>) };
      if (entry.value === undefined) delete map[entry.sub];
      else map[entry.sub] = entry.value;
      next[entry.field] = map;
    }
  }
  return next as T;
}

/**
 * Settings that show at once and are saved by `save`. Saves go one after another, in the order they
 * were made. A failed one puts back what it changed, to the value last saved, and says why in
 * `error`, unless a newer change of the same setting came after it: that one stays. `value` and
 * `setValue` are the settings as the page shows them. `maps` names the settings that are maps, such
 * as the model of each AI: a change to one names only the entries it changes, is saved as is, and a
 * failed one puts back only those entries. `change` ends once the save did, and says why when it put something back.
 * It sends `sent` in place of the change where the helper takes it in other words, such as one pin.
 * `take` is for settings the page was sent with anew: it shows what is new since `before`, such as a pin that is gone,
 * but never puts back what has a save on its way.
 */
export function useSavedSetting<T extends object, Sent extends object = never>(value: T, setValue: (update: (now: T) => T) => void, save: (change: Partial<T> | Sent) => Promise<unknown>, maps: readonly (keyof T & string)[] = []) {
  const [error, setError] = useState<string>();
  const sending = useRef<Promise<unknown>>(Promise.resolve());
  const [edits] = useState(savedEdits);
  const change = (change: Partial<T>, sent?: Sent) => {
    const entries = entriesOf(change, maps);
    const number = edits.start(entries, (entry) => read(value, entry));
    setValue((now) => write(now, entries));
    setError(undefined);
    const saved = sending.current.then(() => save(sent ?? change));
    sending.current = saved.catch(() => undefined);
    return saved.then(
      () => void edits.saved(number),
      (failure: Error) => {
        const back = edits.failed(number);
        if (back.length === 0) return;
        setValue((now) => write(now, back));
        setError(t("common.notSaved", { why: failure.message }));
        return failure.message;
      },
    );
  };
  const take = (sent: Partial<T>, before: Partial<T>) => {
    const now = entriesOf(sent, maps);
    const gone = entriesOf(before, maps).flatMap((entry) => (now.some(({ key }) => key === entry.key) ? [] : [{ ...entry, value: undefined }]));
    const news = [...now, ...gone].filter((entry) => !edits.waiting(entry.key) && !same(entry.value, read(before, entry)));
    if (news.length > 0) setValue((shown) => write(shown, news));
  };
  return { change, take, error, setError };
}
