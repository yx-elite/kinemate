"use client";

import type { Timing } from "@kinemate/schema";
import type { PreviewHandle } from "@kinemate/viewer";
import { numberText } from "@kinemate/words";
import { type RefObject, useCallback, useEffect, useRef, useState } from "react";
import { nextEnd, phaseAt, phaseBoundaries, phaseWindow, stepBeside } from "./layout";

export const SPEEDS = ["0.25", "0.5", "1", "2"] as const;
export type Speed = (typeof SPEEDS)[number];
export const speedText = (speed: Speed) => `${numberText(Number(speed), 2)}×`;

/** Which steps run and which are done: the timeline draws again only when this changes, not each frame. */
export type Phase = { running: ReadonlySet<string>; done: ReadonlySet<string> };
const START: Phase = { running: new Set(), done: new Set() };
const sameSet = (a: ReadonlySet<string>, b: ReadonlySet<string>) => a.size === b.size && [...a].every((id) => b.has(id));
const samePhase = (a: Phase, b: Phase) => sameSet(a.running, b.running) && sameSet(a.done, b.done);

/**
 * Plays the cycle in the 3D view, which keeps the clock. The playhead reaches the page in two ways:
 * `onFrame` hears it each frame, for what moves with it, such as the playhead line, and `phase`
 * changes only when a step starts or ends, for what React draws. `order` is the steps as they start.
 */
export function usePlayer(view: RefObject<PreviewHandle | null>, timing: Timing, order: readonly { id: string }[]) {
  const [playing, setPlaying] = useState(false);
  const [phase, setPhase] = useState<Phase>(START);
  const [loop, setLoop] = useState(true);
  const [speed, setSpeed] = useState<Speed>("1");
  const [pauseEach, setPauseEach] = useState(false);
  const at = useRef(0);
  const frames = useRef(new Set<(seconds: number) => void>());
  const phaseWas = useRef(START);
  const { times } = timing;

  useEffect(() => {
    const handle = view.current;
    const bounds = phaseBoundaries(times);
    let window = { low: Infinity, high: -Infinity };
    handle?.watchPlayhead((seconds, plays) => {
      at.current = seconds;
      for (const frame of frames.current) frame(seconds);
      setPlaying(plays);
      // Between step boundaries the running/done sets cannot change: skip allocating Sets 60×/sec.
      if (seconds >= window.low && seconds < window.high) return;
      window = phaseWindow(bounds, seconds);
      const now = phaseAt(seconds, times);
      if (!samePhase(now, phaseWas.current)) {
        phaseWas.current = now;
        setPhase(now);
      }
    });
    return () => handle?.watchPlayhead();
  }, [view, times]);

  const play = (next: { speed: Speed; loop: boolean; pauseEach: boolean }, until?: number) =>
    view.current?.play(Number(next.speed), next.loop, until ?? (next.pauseEach ? (nextEnd(times, at.current >= timing.cycle ? 0 : at.current) ?? timing.cycle) : undefined));
  const settings = { speed, loop, pauseEach };
  /** A change while it plays takes effect at once, from where it is. */
  const change = (next: Partial<typeof settings>) => {
    const all = { ...settings, ...next };
    setSpeed(all.speed);
    setLoop(all.loop);
    setPauseEach(all.pauseEach);
    if (playing) play(all);
  };
  const seek = (seconds: number) => view.current?.setPlayhead(seconds);
  /** Whoever moves with the playhead, each frame, from where it is now. Gives a way to stop hearing it. The same function on every render, so a page hears it once. */
  const onFrame = useCallback((frame: (seconds: number) => void) => {
    frames.current.add(frame);
    frame(at.current);
    return () => void frames.current.delete(frame);
  }, []);
  /** Goes to the step after the playhead, or the one before it, without playing. */
  const goBeside = (way: 1 | -1) => {
    const step = stepBeside(order, times, at.current, way);
    if (step) seek(times.get(step.id)!.start);
    else if (way === -1) seek(0);
  };

  return {
    playing,
    phase,
    settings,
    change,
    seek,
    goBeside,
    /** Where the playhead is now, in seconds. */
    now: () => at.current,
    onFrame,
    toggle: () => (playing ? view.current?.pause() : play(settings)),
    /** Plays from where the playhead is, as `next` says, until `until` seconds when given. */
    play,
    /** Plays the next step from its start to its end, then pauses: from the first step again after the last. */
    nextStep() {
      const step = stepBeside(order, times, at.current, 1) ?? order[0];
      if (!step) return;
      const { start, end } = times.get(step.id)!;
      seek(start);
      play(settings, end);
    },
  };
}

export type Player = ReturnType<typeof usePlayer>;
