"use client";

import { type MotionFile, timing } from "@kinemate/schema";
import type { PreviewHandle } from "@kinemate/viewer";
import { type RefObject, useEffect, useState } from "react";
import type { Playing } from "./talk-stage";

/** Plays the cycle of a machine from a STEP file on the 3D view, over and over. */
export function usePlayback(view: RefObject<PreviewHandle | null>, motion: MotionFile | null, shown: boolean): Playing {
  const [playing, setPlaying] = useState(false);
  const [at, setAt] = useState(0);
  const long = motion ? timing([...motion.steps]).cycle : 0;
  const runs = playing && shown && long > 0;
  useEffect(() => {
    if (!runs) return;
    const stage = view.current;
    let told = 0;
    stage?.watchPlayhead((seconds) => {
      const now = performance.now();
      // The slider needs no more than some steps a second: the 3D view gets every picture.
      if (now - told < 60) return;
      told = now;
      setAt(seconds);
    });
    stage?.play(1, true);
    return () => {
      stage?.pause();
      stage?.watchPlayhead();
    };
  }, [runs, motion, view]);
  const go = (seconds: number) => {
    setPlaying(false);
    setAt(seconds);
    view.current?.setPlayhead(seconds);
  };
  return { playing, setPlaying, at: Math.min(at, long), long, go };
}
