import type { Timing } from "./ai-run.ts";

/** How long the camera takes to go from one shot to the next, in seconds. */
export const TOUR_GLIDE = 1.5;
/** How long before its step starts a shot's camera gets there, when it can: the move begins in a picture that has settled. */
export const TOUR_SETTLE = 0.5;
/** How much of a long step's move a shot that comes late must still show, in seconds. */
export const TOUR_SEEN = 1;

/** What the schedule needs of a shot: how long it lasts once the camera got there, and the step it shows, if any. */
type Timed = { seconds: number; step?: string };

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
 * have, follows the one before it at once.
 */
export function tourTimes(shots: readonly Timed[], { times, cycle }: Pick<Timing, "times" | "cycle">, from = 0): TourTimes {
  const placed: ShotTime[] = [];
  let now = 0;
  for (const [at, shot] of shots.entries()) {
    const glide = at === 0 ? 0 : TOUR_GLIDE;
    const step = times.get(shot.step ?? "");
    let arrive = now + glide;
    if (step && cycle > 0) {
      // The window the camera may get there in, in the cycle's own seconds, and the first loop whose window it can still reach.
      const [early, late] = [step.start - TOUR_SETTLE, step.start + Math.max(0, step.end - step.start - TOUR_SEEN)];
      const loops = Math.ceil((arrive - (late - from)) / cycle - 1e-9);
      arrive = Math.max(arrive, early - from + loops * cycle);
      const before = placed.at(-1);
      if (before) before.end = arrive - glide;
    }
    placed.push({ start: arrive - glide, arrive, end: arrive + shot.seconds });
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
    if (start !== undefined) return (((start - TOUR_SETTLE - before - (at === 0 ? 0 : TOUR_GLIDE)) % cycle) + cycle) % cycle;
    before += (at === 0 ? 0 : TOUR_GLIDE) + shot.seconds;
  }
  return 0;
}

/** Which shot of `times` the tour is in at tour time `t`, from the time the camera sets out for it: its index, or the last one past the end. */
export function shotAt(times: TourTimes, t: number): number {
  const at = times.shots.findIndex((shot) => t < shot.end);
  return at === -1 ? times.shots.length - 1 : at;
}
