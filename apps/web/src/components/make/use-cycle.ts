"use client";

import { useEffect, useEffectEvent, useState } from "react";
import type { Playing } from "./talk-stage";
import { createNow, type Now } from "./use-now";

/** The slider, and all else on the page that goes by `at`, hears of it this often, in ms. What moves goes by `clock`, which has every picture. */
const TELLS = 60;

/**
 * Plays something that takes `long` seconds, over and over. `pose` stands it where it is at a moment of it, for each picture, and another `of` is another
 * thing to play. With `once` it stops at its end.
 */
export function useCycle({ of, long, pose, shown, once = false }: { of: unknown; long: number; pose: (seconds: number) => void; shown: boolean; once?: boolean }): Playing & { clock: Now<number> } {
  const [playing, setPlaying] = useState(false);
  const [at, setAt] = useState(0);
  const [clock] = useState(() => createNow(0));
  const stand = useEffectEvent(pose);
  const runs = playing && shown && long > 0;
  const start = useEffectEvent(() => (once && clock.now() >= long ? 0 : clock.now()));
  useEffect(() => {
    if (!runs) return;
    const from = performance.now() - start() * 1000;
    let told = 0;
    let frame = requestAnimationFrame(function next(now) {
      const gone = Math.max(0, now - from) / 1000;
      const seconds = once ? Math.min(gone, long) : gone % long;
      clock.set(seconds);
      stand(seconds);
      if (once && gone >= long) {
        setAt(long);
        setPlaying(false);
        return;
      }
      if (now - told > TELLS) {
        told = now;
        setAt(seconds);
      }
      frame = requestAnimationFrame(next);
    });
    return () => cancelAnimationFrame(frame);
  }, [runs, long, of, once, clock]);
  // While it stands still, the parts stand where the slider is, also after the plan changed.
  useEffect(() => {
    if (!runs) stand(Math.min(at, long));
  }, [runs, at, long, of, shown]);
  const go = (seconds: number) => (clock.set(seconds), setAt(seconds));
  return {
    playing,
    // It stops where it is right then, and not where the slider last was.
    setPlaying: (on: boolean) => (go(clock.now()), setPlaying(on)),
    at: Math.min(at, long),
    long,
    go: (seconds: number) => (setPlaying(false), go(seconds)),
    clock,
  };
}
