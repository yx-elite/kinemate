"use client";

import { useEffect } from "react";
import { sharedMap } from "@/lib/shared-map";

/**
 * Asks the helper something again and again, once for everything on the page that wants to know, and only while the page shows.
 * A failed read keeps what was read; the next one tries again. `every` is how long it rests, by what it read last, and `gap`
 * the least time between two reads, also when `ask` wants one now.
 */
export function sharedPoll<T>({ read, every, gap }: { read: () => Promise<T>; every: (last: T | undefined) => number; gap: number }) {
  const answers = sharedMap<T>();
  let lastJson: string | undefined;
  let askedAt = -Infinity;
  let reading = false;
  /** Someone asked while a read was on its way: what it brings may be too old for them. */
  let again = false;
  let listeners = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const readIn = (ms: number) => {
    clearTimeout(timer);
    timer = setTimeout(() => void readNow(), ms);
  };
  async function readNow(): Promise<void> {
    // The page tells when it shows again.
    if (document.hidden || listeners === 0) return;
    [reading, again, askedAt] = [true, false, performance.now()];
    const found = await read().catch(() => undefined);
    reading = false;
    const json = JSON.stringify(found);
    if (found !== undefined && json !== lastJson) {
      lastJson = json;
      answers.set("", found);
    }
    readIn(again ? gap : every(answers.get("")));
  }
  /** Reads as soon as it may, such as right after something changed in this window. */
  function ask(): void {
    if (reading) again = true;
    else readIn(Math.max(0, askedAt + gap - performance.now()));
  }

  function subscribe(): () => void {
    listeners += 1;
    if (listeners === 1) {
      ask();
      document.addEventListener("visibilitychange", ask);
    }
    return () => {
      listeners -= 1;
      if (listeners > 0) return;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", ask);
    };
  }

  return {
    ask,
    /** What was read last, drawn again when it changes. Undefined until the first answer. */
    useValue(): T | undefined {
      useEffect(subscribe, []);
      return answers.useValue("");
    },
  };
}
