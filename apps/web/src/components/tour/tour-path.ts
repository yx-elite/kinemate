import { boxMiddle, carriedThings, type DrawnBox, type MotionFile, movedPoint, placesOf, STILL, type ShotCamera, shotAt, type Timing, type TourShot, type TourTimes, tourStart, tourTimes } from "@kinemate/schema";
import { type CameraPose, dollyPose, glidePose, type PreviewHandle, shotPose } from "@kinemate/viewer";

/**
 * Where a shot's camera stands a share `u` (0 to 1) through its move, with the cycle at `playhead`
 * seconds: a shot whose camera follows a thing moves with it as the cycle plays.
 */
export type ShotFrame = (u: number, playhead: number) => CameraPose;

/** Where the middle of the group `id` stands at `seconds` into the cycle, in metres in the machine's own frame, or null when it is not known. */
export type Follow = (id: string, seconds: number) => readonly number[] | null;

/**
 * Where each group of `motion` stands as the cycle plays, from its box as drawn (mm, by group id): a
 * copy of a carried thing goes by the box of the thing it copies.
 */
export function followOf(motion: Pick<MotionFile, "belts" | "groups" | "stations" | "steps">, boxes: ReadonlyMap<string, DrawnBox>): Follow {
  const places = placesOf(motion, boxes);
  const copies = new Map(carriedThings(motion.groups).flatMap((thing) => (thing.copyOf === undefined ? [] : [[thing.id, thing.copyOf] as const])));
  return (id, seconds) => {
    const box = boxes.get(id) ?? boxes.get(copies.get(id) ?? "");
    if (!box) return null;
    return movedPoint(places.at(seconds).get(id)?.move ?? STILL, boxMiddle(box)).map((at) => at / 1000);
  };
}

type Point = CameraPose["position"];
const moved = (point: readonly number[], by: (at: number, axis: number) => number): Point => [by(point[0]!, 0), by(point[1]!, 1), by(point[2]!, 2)];
const metres = ({ position, target }: ShotCamera["start"]): CameraPose => ({ position: moved(position, (at) => at / 1000), target: moved(target, (at) => at / 1000) });

/**
 * The frame of a shot that sets its own camera: it dollies from its start to its end. With `follow`,
 * the whole camera moves as the followed group's middle does from `anchor` seconds, the time its
 * poses were set for.
 */
export function cameraFrame(camera: ShotCamera, anchor: number, follow?: Follow): ShotFrame {
  const [start, end] = [metres(camera.start), metres(camera.end)];
  const id = camera.follow;
  const from = id === undefined ? null : follow?.(id, anchor);
  return (u, playhead) => {
    const pose = dollyPose(start, end, u);
    const now = from && id !== undefined ? follow?.(id, playhead) : null;
    if (!from || !now) return pose;
    const by = (at: number, axis: number) => at + now[axis]! - from[axis]!;
    return { position: moved(pose.position, by), target: moved(pose.target, by) };
  };
}

/**
 * The frame of each of `shots`: its own camera, or the 3D view's framing of what it shows, its parts
 * or its step's wherever they go during the step, or the whole machine, moved as its move says. `sky`
 * is the machine's up. Null while no model shows.
 */
export function shotFrames(stage: PreviewHandle, shots: readonly TourShot[], { times }: Pick<Timing, "times">, partsOf: (step: string) => readonly string[], sky: readonly number[], follow?: Follow): ShotFrame[] | null {
  const frames = shots.map((shot): ShotFrame | null => {
    const time = times.get(shot.step ?? "");
    if (shot.camera) return cameraFrame(shot.camera, time?.start ?? 0, follow);
    const paths = shot.parts ?? (shot.step ? partsOf(shot.step) : []);
    const during = time ? [time.start, (time.start + time.end) / 2, time.end] : [];
    const base = stage.shotOf(paths, shot.from, during) ?? stage.shotOf([], shot.from);
    return base && ((u) => shotPose(base, shot.move, u, sky));
  });
  return frames.every((frame) => frame !== null) ? (frames as ShotFrame[]) : null;
}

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
 * through it as the shot's frame says. With `still`, the camera cuts from shot to shot and holds
 * still in each.
 */
export function momentOf(pass: Pass, t: number, frames: readonly ShotFrame[], { cycle }: Pick<Timing, "cycle">, still: boolean): Moment {
  const { times, order, hold } = pass;
  const playhead = cycle > 0 ? (times.from + t) % cycle : 0;
  const poseOf = (at: number, u: number): CameraPose => (at === 0 ? hold : frames[order[at - 1]!]!(still ? 0.5 : u, playhead));
  const at = Math.max(0, shotAt(times, t));
  const time = times.shots[at]!;
  const u = time.end > time.arrive ? Math.min(1, Math.max(0, (t - time.arrive) / (time.end - time.arrive))) : 1;
  const gliding = at > 0 && t < time.arrive && !still;
  return {
    pose: gliding ? glidePose(poseOf(at - 1, 1), poseOf(at, 0), (t - time.start) / (time.arrive - time.start)) : poseOf(at, u),
    shot: order[Math.max(0, at - 1)] ?? 0,
    through: at === 0 ? 0 : time.end > time.start ? Math.min(1, Math.max(0, (t - time.start) / (time.end - time.start))) : 1,
    playhead,
  };
}
