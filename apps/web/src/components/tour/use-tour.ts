"use client";

import { type Film, type FilmHiding, filmOf, type Timing, type TourShot } from "@kinemate/schema";
import type { CameraPose, PreviewHandle } from "@kinemate/viewer";
import { type RefObject, useEffect, useEffectEvent, useRef, useState } from "react";
import { glassAt, momentOf, type Pass, passAgain, passFrom, type ShotFrame, type ShotView, shotViews } from "./tour-path";

/** What the screen needs each frame of a tour: which shot shows, how far through it and the whole tour it is, and where the cycle stands. */
export type TourFrame = {
  /** The shot on screen, by its place in the film, and how far through it the camera is, from 0 to 1, its glide in included. */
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

/** A tour on screen: the shot it shows, by its place in the film, and whether it waits. */
type TourState = { shot: number; paused: boolean };

/** What a tour is filmed from. */
type Filmed = {
  framesOf: (shots: readonly TourShot[]) => ShotFrame[] | null;
  /** The parts `shot` draws see-through while it shows, or null for none: `views` are where its camera stands at a few moments, for what is in the way. */
  glassOf: (shot: TourShot, views: () => ShotView[]) => readonly string[] | null;
  /** What the film leaves out while `shot` shows. */
  hidingOf: (shot: TourShot) => FilmHiding;
};

type Input = Filmed & {
  view: RefObject<PreviewHandle | null>;
  timing: Timing;
  still: boolean;
};

/**
 * Plays the film of a tour in the 3D view: the cycle plays at its own speed through the shots, jumps over
 * the parts that no shot shows, and the camera goes from shot to shot, with each shot's slow move while
 * it holds. At the end it goes round again. `framesOf` gives the frame of each shot, as the 3D view
 * frames it when the tour starts. `still` is for someone who asked for less
 * motion: the camera cuts from shot to shot and holds still, though a fade still fades. While a shot
 * shows, and until the camera is gone from it, the parts `glassOf` gives for it are see-through, found
 * once for each shot. The parts `hidingOf` gives are hidden from when the camera sets off for it.
 */
export function useTour({ view, timing, still, framesOf, glassOf, hidingOf }: Input) {
  const [state, setState] = useState<TourState | null>(null);
  const [shots, setShots] = useState<readonly TourShot[]>([]);
  const listeners = useRef(new Set<(frame: TourFrame) => void>());
  /** What a tour needs between frames: its film, what it is filmed from when that isn't the open tour's, each shot's frame and glass, and the pass under way with how far into it. */
  const live = useRef<{ film: Film<TourShot>; own?: Filmed; frames: ShotFrame[]; glass: (readonly string[] | null)[]; pass: Pass; t: number; paused: boolean; shown: number; leaves?: number; frame: number; before: number } | null>(null);
  const setup = useRef({ timing, still, framesOf, glassOf, hidingOf });
  useEffect(() => {
    setup.current = { timing, still, framesOf, glassOf, hidingOf };
  });

  const here = (): CameraPose => view.current?.pose() ?? { position: [1, -1, 1], target: [0, 0, 0] };

  /** Moves the tour on by `seconds`: the cycle, the camera, and whoever listens. */
  const step = (seconds: number) => {
    const tour = live.current;
    const stage = view.current;
    if (!tour || !stage) return;
    const { timing: now, still: calm, hidingOf: hidingFor } = { ...setup.current, ...tour.own };
    // A frame's own time may lie before the moment the tour started.
    if (!tour.paused) tour.t += Math.min(Math.max(0, seconds), 0.1);
    if (tour.t >= tour.pass.length) {
      tour.t -= tour.pass.length;
      tour.pass = passAgain(tour.film, now);
    }
    const moment = momentOf(tour.pass, tour.t, tour.frames, now, calm);
    if (now.cycle > 0) stage.setPlayhead(moment.playhead);
    stage.steer(moment.pose);
    if (moment.shot !== tour.shown || moment.leaves !== tour.leaves) {
      if (moment.shot !== tour.shown) setState({ shot: moment.shot, paused: tour.paused });
      tour.shown = moment.shot;
      tour.leaves = moment.leaves;
      stage.setFilmHiding(hidingFor(tour.film.shots[moment.shot]!.shot));
      stage.setGlass(glassAt(moment, (shot) => tour.glass[shot] ?? null), "tour");
    }
    for (const listener of listeners.current) listener({ shot: moment.shot, through: moment.through, at: tour.t, length: tour.pass.length, playhead: moment.playhead, dark: moment.dark });
  };

  const loop = (now: number) => {
    const tour = live.current;
    if (!tour) return;
    step((now - tour.before) / 1000);
    tour.before = now;
    tour.frame = requestAnimationFrame(loop);
  };

  /** Plays the tour `all`, from its shot of the id `first`, or the next one the film shows, or from its start: the camera goes there from where it is. `own` is what a tour is filmed from that isn't the open one, such as one Kinora suggests. */
  function play(all: readonly TourShot[], first?: string, own?: Filmed) {
    const stage = view.current;
    const { timing: now, still: calm, framesOf: framesFor, glassOf: glassFor } = { ...setup.current, ...own };
    const film = filmOf(all, now);
    const shown = film.shots.map(({ shot }) => shot);
    const frames = framesFor(shown);
    if (!stage || !frames || shown.length === 0) return;
    const was = live.current;
    const after = new Set(all.slice(Math.max(0, all.findIndex(({ id }) => id === first))).map(({ id }) => id));
    const from = Math.max(0, shown.findIndex(({ id }) => after.has(id)));
    if (!was) stage.pause();
    // Every part solid while the tour looks for what is in the way of each shot.
    stage.setGlass(null, "tour");
    const glass = shown.map((shot, at) => glassFor(shot, () => shotViews(film, at, frames, now, calm)));
    live.current = { film, own, frames, glass, pass: passFrom(film, from, here(), now), t: 0, paused: false, shown: -1, frame: was?.frame ?? 0, before: performance.now() };
    setShots(shown);
    if (!was) live.current.frame = requestAnimationFrame(loop);
    step(0);
  }

  /** Gives the 3D view back as it was before the tour. */
  function giveBack() {
    view.current?.steer(null);
    view.current?.setGlass(null, "tour");
    view.current?.setFilmHiding(null);
  }
  const handOver = useEffectEvent(giveBack);

  /** Ends the tour: the camera goes back to where it stood before, and the cycle waits where it is. */
  function stop() {
    const tour = live.current;
    if (!tour) return;
    cancelAnimationFrame(tour.frame);
    live.current = null;
    giveBack();
    setState(null);
  }

  useEffect(
    () => () => {
      const tour = live.current;
      if (tour) cancelAnimationFrame(tour.frame);
      live.current = null;
      handOver();
    },
    [],
  );

  return {
    /** The tour on screen, or null while none plays. */
    state,
    /** The shots of the film on screen. */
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
      const shown = tour.film.shots.map(({ shot }) => shot);
      play(shown, shown[(tour.shown + by + shown.length) % shown.length]!.id, tour.own);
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
