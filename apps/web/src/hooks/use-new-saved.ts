import { useState } from "react";

/** Whether two saved choices hold the same. */
export const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Calls `changed` while the screen draws, when `saved` comes with other contents than the last time,
 * as after a teammate's save reached the page. `changed` gets what was saved before. It may set only
 * the state of the component that calls this.
 */
export function useNewSaved<T>(saved: T, changed: (before: T) => void): void {
  const [last, setLast] = useState(saved);
  if (last === saved) return;
  setLast(saved);
  if (!same(last, saved)) changed(last);
}
