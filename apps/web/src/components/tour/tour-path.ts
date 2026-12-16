import { shotAt, type Timing, type TourShot, type TourTimes, tourStart, tourTimes } from "@kinemate/schema";
import { type CameraPose, glidePose, shotPose } from "@kinemate/viewer";

/**
 * One pass of a tour: the shots it plays, by their place in the tour, after a still first one that
 * holds the camera where it stood, and the times of all of them.
 */
export type Pass = { order: number[]; times: TourTimes; hold: CameraPose };

/** A pass from shot `first` on, setting off from `hold`, with the cycle at `from` seconds, or where it should be for the first shot to be on time. */
export function passOf(shots: readonly TourShot[], first: number, timing: Pick<Timing, "times" | "cycle">, hold: CameraPose, from?: number): Pass {
  const order = shots.map((_, index) => index).slice(first);
  const timed = [{ seconds: 0 }, ...order.map((index) => shots[index]!)];
  return { order, times: tourTimes(timed, timing, from ?? tourStart(timed, timing)), hold };
}

/** What a tour shows at one moment of a pass. */
export type Moment = {
  /** Where the camera stands. */
  pose: CameraPose;
  /** The shot on screen, by its place in the tour: the still first one belongs to the shot it glides to. */
  shot: number;
  /** How far through that shot the camera is, from 0 to 1, its glide in included. */
  through: number;
  /** Where the cycle stands, in seconds. */
  playhead: number;
};

/**
 * What a pass shows `t` seconds in: the cycle, and the camera, on its way to a shot or moving
 * through it as the shot's move says. `bases` frame each shot; `sky` is the machine's up. With
 * `still`, the camera cuts from shot to shot and holds still in each.
 */
export function momentOf(pass: Pass, t: number, shots: readonly TourShot[], bases: readonly CameraPose[], { cycle }: Pick<Timing, "cycle">, sky: readonly number[], still: boolean): Moment {
  const { times, order, hold } = pass;
  const poseOf = (at: number, u: number): CameraPose => (at === 0 ? hold : shotPose(bases[order[at - 1]!]!, shots[order[at - 1]!]!.move, still ? 0.5 : u, sky));
  const at = Math.max(0, shotAt(times, t));
  const time = times.shots[at]!;
  const u = time.end > time.arrive ? Math.min(1, Math.max(0, (t - time.arrive) / (time.end - time.arrive))) : 1;
  const gliding = at > 0 && t < time.arrive && !still;
  return {
    pose: gliding ? glidePose(poseOf(at - 1, 1), poseOf(at, 0), (t - time.start) / (time.arrive - time.start)) : poseOf(at, u),
    shot: order[Math.max(0, at - 1)] ?? 0,
    through: at === 0 ? 0 : time.end > time.start ? Math.min(1, Math.max(0, (t - time.start) / (time.end - time.start))) : 1,
    playhead: cycle > 0 ? (times.from + t) % cycle : 0,
  };
}
