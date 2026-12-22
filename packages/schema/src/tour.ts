import type { Timing } from "./ai-run.ts";
import type { TourTransition } from "./look.ts";

/** How long the camera takes to go from one shot to the next, in seconds. */
export const TOUR_GLIDE = 1.5;
/** How long a fade between two shots takes, in seconds: the picture goes dark, the camera jumps, and it comes back. */
export const TOUR_FADE = 1;

/** How long the tour takes to go into `shot`, in seconds, as its `transition` says: none for the `first`, nor for a cut. */
export const transitionTime = (shot: { transition?: TourTransition }, first: boolean) => (first || shot.transition === "cut" ? 0 : shot.transition === "fade" ? TOUR_FADE : TOUR_GLIDE);

/** How long before its step starts a shot's camera gets there, when it can: the move begins in a picture that has settled. */
export const TOUR_SETTLE = 0.5;
/** How much of a long step's move a shot that comes late must still show, in seconds. */
export const TOUR_SEEN = 1;

/**
 * When the camera gets to a shot of a step that runs from `start` to `end` in the cycle, if it can be
 * there at `ready` at the earliest: `TOUR_SETTLE` before the step starts, in the first loop that leaves
 * it the time, or at once while `TOUR_SEEN` of a long step is still to come. In the cycle's own seconds,
 * counted on from loop to loop.
 */
export function arriveFor({ start, end }: { start: number; end: number }, ready: number, cycle: number): number {
  const [early, late] = [start - TOUR_SETTLE, start + Math.max(0, end - start - TOUR_SEEN)];
  return Math.max(ready, early + Math.ceil((ready - late) / cycle - 1e-9) * cycle);
}

/** What the schedule needs of a shot: how long it lasts once the camera got there, the step it shows, if any, and how the tour goes into it. */
type Timed = { seconds: number; step?: string; transition?: TourTransition };

/**
 * One shot of a tour in time, in seconds of the tour: the camera sets out for it at `start`, gets
 * there at `arrive`, and stays until `end`, when it sets out for the next one. The first shot has no
 * way to come, so it starts where it arrives.
 */
export type ShotTime = { start: number; arrive: number; end: number };

/** A tour in time: each shot's times, in order, how long the whole tour lasts, and where the cycle stands when it starts. */
export type TourTimes = { shots: ShotTime[]; length: number; from: number };

/**
 * Where each shot of a tour falls in time while the cycle plays on and on, never stopping. The cycle
 * stands at `from` seconds when the tour starts and loops at its own speed, so the playhead is
 * `(from + t) % cycle` at tour time t. A shot of a step gets there `TOUR_SETTLE` before the step
 * starts, in the first loop of the cycle that leaves the camera time to come; a long move may also
 * be joined late, while `TOUR_SEEN` of it is still to come. Until the camera must set out, the shot
 * before stays, its camera moving on more slowly. A shot of no step, or of a step the cycle doesn't
 * have, follows the one before it at once. The way into a shot takes as long as its `transition`:
 * `TOUR_GLIDE`, `TOUR_FADE`, or nothing for a cut.
 */
export function tourTimes(shots: readonly Timed[], { times, cycle }: Pick<Timing, "times" | "cycle">, from = 0): TourTimes {
  const placed: ShotTime[] = [];
  let now = 0;
  for (const [at, shot] of shots.entries()) {
    const coming = transitionTime(shot, at === 0);
    const step = times.get(shot.step ?? "");
    let arrive = now + coming;
    if (step && cycle > 0) {
      arrive = arriveFor(step, arrive + from, cycle) - from;
      const before = placed.at(-1);
      if (before) before.end = arrive - coming;
    }
    placed.push({ start: arrive - coming, arrive, end: arrive + shot.seconds });
    now = arrive + shot.seconds;
  }
  return { shots: placed, length: now, from };
}

/**
 * Where the cycle should stand when a tour starts, so its first shot of a step arrives just as the
 * camera can get there, with no wait: the shots before it play first, then the glide to it.
 */
export function tourStart(shots: readonly Timed[], timing: Pick<Timing, "times" | "cycle">): number {
  const { times, cycle } = timing;
  if (cycle <= 0) return 0;
  let before = 0;
  for (const [at, shot] of shots.entries()) {
    const start = times.get(shot.step ?? "")?.start;
    if (start !== undefined) return (((start - TOUR_SETTLE - before - transitionTime(shot, at === 0)) % cycle) + cycle) % cycle;
    before += transitionTime(shot, at === 0) + shot.seconds;
  }
  return 0;
}

/** Which shot of `times` the tour is in at tour time `t`, from the time the camera sets out for it: its index, or the last one past the end. */
export function shotAt(times: TourTimes, t: number): number {
  const at = times.shots.findIndex((shot) => t < shot.end);
  return at === -1 ? times.shots.length - 1 : at;
}
