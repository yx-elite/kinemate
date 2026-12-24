import { sameContents } from "@kinemate/schema";
import { useState } from "react";

/** Whether two saved choices hold the same. */
export const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Calls `changed` while the screen draws, when `saved` comes with other contents than the last time,
 * as after a teammate's save reached the page, and gives what it was then. It may set only the state of
 * the component that calls this.
 */
export function useNewSaved<T>(saved: T, changed: (before: T) => void): void {
  const [last, setLast] = useState(saved);
  if (last === saved) return;
  setLast(saved);
  if (!same(last, saved)) changed(last);
}

/**
 * What a file held while this window builds, as its own saves went through (`landed`). A page read just before such a
 * save can arrive just after it. What it brings is then one of those values (`isOld`): no news, and never to go over
 * the newer one. Nobody else saves meanwhile, and a change of Kinora's to the tour is made in this window too, so nothing
 * is missed.
 */
export function useOwnSaves<T>(building: boolean) {
  const [turn, setTurn] = useState<{ building: boolean; held: readonly T[] }>({ building, held: [] });
  if (turn.building !== building) setTurn({ building, held: [] });
  return {
    landed: (before: T, now: T) => setTurn((turn) => ({ ...turn, held: [...turn.held, before, now] })),
    isOld: (value: T) => building && turn.building && turn.held.some((one) => sameContents(one, value)),
  };
}
