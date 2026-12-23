"use client";

import type { Timing, TourShot } from "@kinemate/schema";
import type { CameraPose, PreviewHandle } from "@kinemate/viewer";
import { type RefObject, useEffect, useRef, useState } from "react";
import { glassAt, momentOf, type Pass, passOf, type ShotFrame, shotViews } from "./tour-path";

/** What the screen needs each frame of a tour: which shot shows, how far through it and the whole tour it is, and where the cycle stands. */
export type TourFrame = {
  /** The shot on screen, by its place in the tour, and how far through it the camera is, from 0 to 1, its glide in included. */
  shot: number;
  through: number;
  /** Seconds since this pass of the tour started, and how long the pass lasts. */
  at: number;
  length: number;
  /** Where the cycle stands, in seconds. */
  playhead: number;
  /** How dark the picture is, from 0 to 1, in a fade between two shots. */
  dark: number;
};

/** A tour on screen: the shot it shows, and whether it waits. */
export type TourState = { shot: number; paused: boolean };

type Input = {
  view: RefObject<PreviewHandle | null>;
  timing: Timing;
  still: boolean;
  framesOf: (shots: readonly TourShot[]) => ShotFrame[] | null;
  /** The parts `shot` draws see-through while it shows, or null for none: `views` are where its camera stands at a few moments, for what is in the way. */
  glassOf: (shot: TourShot, views: () => { pose: CameraPose; at: number }[]) => readonly string[] | null;
};

/**
 * Plays a tour of `shots` in the 3D view: the cycle plays on and on at its own speed, and the camera
 * goes from shot to shot as the tour's times say, with each shot's slow move while it holds. At the
 * end it starts again from the first shot, as the cycle never stops. `framesOf` gives the frame of
 * each shot, as the 3D view frames it when the tour starts. `still` is for someone who asked for less
 * motion: the camera cuts from shot to shot and holds still, though a fade still fades. While a shot
 * shows, and until the camera is gone from it, the parts `glassOf` gives for it are see-through, found
 * once for each shot.
 */
export function useTour({ view, timing, still, framesOf, glassOf }: Input) {
  const [state, setState] = useState<TourState | null>(null);
  const [shots, setShots] = useState<readonly TourShot[]>([]);
  const listeners = useRef(new Set<(frame: TourFrame) => void>());
  /** What a tour needs between frames: the shots, each one's frame, the pass under way and how far into it, and where the camera stood before. */
  const live = useRef<{ shots: readonly TourShot[]; frames: ShotFrame[]; pass: Pass; t: number; paused: boolean; home: CameraPose | null; shown: number; leaves?: number; frame: number; before: number; glass: Map<number, readonly string[] | null> } | null>(null);
  const setup = useRef({ timing, still, framesOf, glassOf });
  useEffect(() => {
    setup.current = { timing, still, framesOf, glassOf };
  });

  /** Finds what each shot of the pass under way draws see-through, once for each shot. */
  const findGlass = () => {
    const tour = live.current;
    if (!tour) return;
    const { timing: now, still: calm, glassOf: glassFor } = setup.current;
    tour.pass.order.forEach((index, k) => {
      if (!tour.glass.has(index)) tour.glass.set(index, glassFor(tour.shots[index]!, () => shotViews(tour.pass, k, tour.frames, now, calm)));
    });
  };

  const here = (): CameraPose => view.current?.pose() ?? { position: [1, -1, 1], target: [0, 0, 0] };

  /** Moves the tour on by `seconds`: the cycle, the camera, and whoever listens. */
  const step = (seconds: number) => {
    const tour = live.current;
    const stage = view.current;
    if (!tour || !stage) return;
    const { timing: now, still: calm } = setup.current;
    if (!tour.paused) tour.t += Math.min(seconds, 0.1);
    if (tour.t >= tour.pass.times.length) {
      // Round again, from the first shot, with the cycle where it is: it never stops.
      const playhead = now.cycle > 0 ? (tour.pass.times.from + tour.t) % now.cycle : 0;
      tour.pass = passOf(tour.shots, 0, now, here(), playhead);
      tour.t = 0;
      findGlass();
    }
    const moment = momentOf(tour.pass, tour.t, tour.frames, now, calm);
    if (now.cycle > 0) stage.setPlayhead(moment.playhead);
    stage.steer(moment.pose);
    if (moment.shot !== tour.shown || moment.leaves !== tour.leaves) {
      if (moment.shot !== tour.shown) setState({ shot: moment.shot, paused: tour.paused });
      tour.shown = moment.shot;
      tour.leaves = moment.leaves;
      stage.setGlass(glassAt(moment, (shot) => tour.glass.get(shot) ?? null), "tour");
    }
    for (const listener of listeners.current) listener({ shot: moment.shot, through: moment.through, at: tour.t, length: tour.pass.times.length, playhead: moment.playhead, dark: moment.dark });
  };

  const loop = (now: number) => {
    const tour = live.current;
    if (!tour) return;
    step((now - tour.before) / 1000);
    tour.before = now;
    tour.frame = requestAnimationFrame(loop);
  };

  /** Plays the tour of `all` from shot `first`: the camera glides there from where it is. */
  function play(all: readonly TourShot[], first = 0) {
    const stage = view.current;
    const { timing: now } = setup.current;
    const frames = setup.current.framesOf(all);
    if (!stage || !frames || all.length === 0) return;
    const was = live.current;
    const from = Math.min(Math.max(0, first), all.length - 1);
    const pass = passOf(all, from, now, here());
    if (!was) stage.pause();
    // Every part solid while the tour looks for what is in the way of each shot.
    stage.setGlass(null, "tour");
    live.current = { shots: all, frames, pass, t: 0, paused: false, home: was?.home ?? stage.pose(), shown: -1, frame: was?.frame ?? 0, before: performance.now(), glass: new Map() };
    findGlass();
    setShots(all);
    if (!was) live.current.frame = requestAnimationFrame(loop);
    step(0);
  }

  /** Ends the tour: the camera goes back to where it stood before, and the cycle waits where it is. */
  function stop() {
    const tour = live.current;
    if (!tour) return;
    cancelAnimationFrame(tour.frame);
    live.current = null;
    view.current?.steer(null);
    view.current?.setGlass(null, "tour");
    if (tour.home) view.current?.goTo(tour.home);
    setState(null);
  }

  useEffect(
    () => () => {
      const tour = live.current;
      if (tour) cancelAnimationFrame(tour.frame);
      live.current = null;
      view.current?.steer(null);
      view.current?.setGlass(null, "tour");
    },
    [view],
  );

  return {
    /** The tour on screen, or null while none plays. */
    state,
    /** The shots of the tour on screen. */
    shots,
    play,
    stop,
    /** Waits where it is, the cycle too, or goes on. */
    pause(paused = !live.current?.paused) {
      const tour = live.current;
      if (!tour) return;
      tour.paused = paused;
      setState({ shot: tour.shown, paused });
    },
    /** Goes to the next shot, or the one before, from the first again after the last. */
    skip(by: 1 | -1) {
      const tour = live.current;
      if (!tour) return;
      play(tour.shots, (tour.shown + by + tour.shots.length) % tour.shots.length);
      if (tour.paused) this.pause(true);
    },
    /** Hears each frame of the tour. Gives a way to stop hearing it. */
    onFrame(listener: (frame: TourFrame) => void) {
      listeners.current.add(listener);
      return () => void listeners.current.delete(listener);
    },
  };
}

export type TourPlayer = ReturnType<typeof useTour>;
