"use client";

import { type Film, filmAt, lineAt, playedAt, playFrom, playheadAt, type Timing, type TourShot } from "@kinemate/schema";
import type { PreviewHandle } from "@kinemate/viewer";
import { type RefObject, useCallback, useEffect, useRef, useState } from "react";
import { stir } from "./quiet";
import { openingPass, openingRound, type Pass, passAgain } from "./tour-path";

/** How long the film waits after you last moved its playhead before it plays on, in ms, so it never runs off while you scrub. */
const HOLDS = 150;

/** How the film plays: how fast, and whether it goes round again. */
export type FilmSpeed = { speed: number; loop: boolean };

/** A moment of the film: `t` seconds into `pass`. In a `gap` no shot shows, and it is the last picture of the shot before. */
type FilmPlace = { pass: Pass; t: number; gap: boolean };

/**
 * Where the tour's line stands: the playhead's place in the cycle, and which loop of the tour that is.
 * It follows the playhead of the 3D view (`sync`), and it plays the film: the playhead then runs through
 * the shots, and jumps over the parts that no shot shows.
 */
export function useFilmClock(view: RefObject<PreviewHandle | null>, film: Film<TourShot>, timing: Timing) {
  const [playing, setPlaying] = useState(false);
  const [cycle, setCycle] = useState(1);
  /** What changes each frame, without React: the playhead and its loop, the pass that plays or waits, with how far into it, and the id of a shot that plays alone. */
  const live = useRef({ seconds: 0, cycle: 1, pass: null as Pass | null, t: 0, speed: 1, loop: true, alone: null as string | null, frame: 0, before: 0, holds: 0, drives: false });
  const now = useRef({ film, timing });
  const listeners = useRef(new Set<() => void>());
  const tell = useCallback(() => {
    for (const listener of listeners.current) listener();
  }, []);

  /** Where the line stands, in seconds counted on from loop to loop. */
  const line = useCallback(() => (live.current.cycle - 1) * now.current.timing.cycle + live.current.seconds, []);
  function goTo(loop: number) {
    live.current.cycle = loop;
    setCycle(loop);
  }

  /** Sets the playhead to where the pass is now. In a wrap from the last shot to the first the loop stays the last one. */
  function show() {
    const at = live.current;
    const { film, timing } = now.current;
    const { shots } = at.pass!;
    const from = playedAt(shots, at.t)!;
    const own = film.shots[from.index]!.line + at.t - from.arrive;
    const loop = own < 0 ? at.cycle : Math.floor((own + 1e-6) / (timing.cycle || 1)) + 1;
    at.seconds = playheadAt(lineAt(shots, at.t), timing.cycle);
    if (loop !== at.cycle) goTo(loop);
    // The playhead tells everyone where it is as it is set: this time it is ours.
    at.drives = true;
    view.current?.setPlayhead(at.seconds);
    at.drives = false;
    stir();
    tell();
  }

  function pause() {
    cancelAnimationFrame(live.current.frame);
    setPlaying(false);
  }

  function step(time: number) {
    const at = live.current;
    const { film, timing } = now.current;
    const seconds = (Math.min(Math.max(0, time - at.before), 100) / 1000) * at.speed;
    at.before = time;
    const alone = film.shots.find(({ shot }) => shot.id === at.alone);
    if (film.shots.length === 0 || (at.alone && !alone)) return pause();
    at.frame = requestAnimationFrame(step);
    if (!at.pass) {
      if (time < at.holds) return;
      at.t = playFrom(film.shots, line());
      // From the start again once it is over.
      if (!at.loop && !alone && at.t > film.length - 0.01) at.t = 0;
      at.pass = at.loop && !alone ? openingRound(film, timing) : openingPass(film);
    } else at.t += seconds;
    const end = alone ? alone.end : at.loop ? null : at.pass.length;
    if (end !== null && at.t >= end) {
      at.t = end - 1e-3;
      pause();
    } else if (at.t >= at.pass.length) {
      at.t -= at.pass.length;
      at.pass = passAgain(film, timing);
    }
    show();
  }
  // A change to the shots under it: the film goes on from the same place on the line, and a shot that plays alone to its new end.
  useEffect(() => {
    now.current = { film, timing };
    live.current.pass = null;
    tell();
  }, [film, timing, tell]);
  useEffect(() => () => cancelAnimationFrame(live.current.frame), []);

  return {
    playing,
    /** The loop of the tour the line is in, counted from 1. */
    cycle,
    /** Goes to another loop of the tour, with the playhead where it is. */
    pickCycle(loop: number) {
      live.current.pass = null;
      goTo(loop);
      tell();
    },
    line,
    /** Puts the playhead at `at` on the line. */
    seek(at: number) {
      const { cycle: long } = now.current.timing;
      const loop = Math.max(0, Math.floor((at + 1e-6) / (long || 1)));
      const place = live.current;
      place.pass = null;
      place.alone = null;
      place.seconds = Math.max(0, at - loop * long);
      goTo(loop + 1);
      view.current?.setPlayhead(place.seconds);
      stir();
      tell();
    },
    /** Hears where the 3D view's playhead is, whoever moved it. */
    sync: useCallback(
      (seconds: number) => {
        const at = live.current;
        if (at.drives || seconds === at.seconds) return;
        at.seconds = seconds;
        at.pass = null;
        at.alone = null;
        at.holds = performance.now() + HOLDS;
        stir();
        tell();
      },
      [tell],
    ),
    /** Plays the film from where the line stands, or its shot at `shot` alone. */
    play({ speed, loop }: FilmSpeed, shot?: number) {
      const at = live.current;
      const { film } = now.current;
      view.current?.pause();
      // A pass of one shot alone ends with the film, and not as the camera sets off for the first shot again.
      if (at.loop !== loop || at.alone) at.pass = null;
      if (at.pass && !loop && at.t > at.pass.length - 0.01) at.t = 0;
      const one = shot === undefined ? undefined : film.shots[shot];
      Object.assign(at, { speed, loop, alone: one?.shot.id ?? null, holds: 0, before: performance.now() });
      if (one) Object.assign(at, { pass: openingPass(film), t: one.arrive });
      cancelAnimationFrame(at.frame);
      at.frame = requestAnimationFrame(step);
      setPlaying(film.shots.length > 0);
    },
    /** Another speed, or whether it goes round again, from now on. */
    change({ speed, loop }: FilmSpeed) {
      if (live.current.loop !== loop) live.current.pass = null;
      Object.assign(live.current, { speed, loop });
    },
    pause,
    /** Another tour comes on the line: a shot that plays alone stops, as its id may be one of that tour's too. */
    leaveShot() {
      if (live.current.alone === null) return;
      live.current.alone = null;
      pause();
    },
    /** Which moment of the film shows now, or null while it has no shots. */
    place: useCallback((): FilmPlace | null => {
      const at = live.current;
      const { film } = now.current;
      if (film.shots.length === 0) return null;
      if (at.pass) return { pass: at.pass, t: at.t, gap: false };
      const { t, gap } = filmAt(film.shots, line());
      return { pass: openingPass(film), t, gap };
    }, [line]),
    /** Hears each time another moment shows, in the same turn as the playhead moves, so the machine and the camera are never a frame apart. Gives a way to stop hearing it. */
    onFrame: useCallback((listener: () => void) => {
      listeners.current.add(listener);
      return () => void listeners.current.delete(listener);
    }, []),
    tell,
  };
}
