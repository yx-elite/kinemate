import { boxMiddle, carriedThings, type DrawnBox, movedPoint, moverOf, placesOf, type PlayedMotion, STILL, undo, type ShotCamera, shotAt, type StepTime, type Timing, type TourShot, type TourTimes, type TourTransition, tourStart, tourTimes } from "@kinemate/schema";
import { type CameraPose, dollyPose, glidePose, type PreviewHandle, shotPose } from "@kinemate/viewer";

/**
 * Where a shot's camera stands a share `u` (0 to 1) through its move, with the cycle at `playhead`
 * seconds: a shot whose camera follows a thing moves with it as the cycle plays.
 */
export type ShotFrame = (u: number, playhead: number) => CameraPose;

type Point = CameraPose["position"];
const moved = (point: readonly number[], by: (at: number, axis: number) => number): Point => [by(point[0]!, 0), by(point[1]!, 1), by(point[2]!, 2)];
const metres = ({ position, target }: ShotCamera["start"]): CameraPose => ({ position: moved(position, (at) => at / 1000), target: moved(target, (at) => at / 1000) });

/** What a camera follows, as the cycle moves it: the group that moves it, and its middle as drawn, in mm. */
type Anchor = { group: string; middle: readonly [number, number, number] };

/**
 * Where the middle of what a camera follows stands at `seconds` into the cycle, in metres in the
 * machine's own frame, or null when it is not known: a group or carried thing by its id, or a part
 * or sub-assembly inside one by its path.
 */
export type Follow = (id: string, seconds: number) => readonly number[] | null;

/** Where the parts at `paths` stand now, in metres in the machine's own frame, and the second of the cycle that is, as the 3D view shows them. Null when none shows. */
export type Measure = (paths: readonly string[]) => { middle: readonly number[]; seconds: number } | null;

/**
 * Where each group of `motion` stands as the cycle plays, from its box as drawn (mm, by group id): a
 * copy of a carried thing goes by the box of the thing it copies. A part or sub-assembly inside a
 * group goes with that group, from where `measure` finds it; the group's middle stands in for it
 * while none of it shows.
 */
export function followOf(motion: PlayedMotion, boxes: ReadonlyMap<string, DrawnBox>, measure?: Measure): Follow {
  const places = placesOf(motion, boxes);
  const moveOf = (group: string, seconds: number) => places.at(seconds).get(group)?.move ?? STILL;
  const copies = new Map(carriedThings(motion.groups).flatMap((thing) => (thing.copyOf === undefined ? [] : [[thing.id, thing.copyOf] as const])));
  /** The middle as drawn of each part or sub-assembly followed, in mm, by its path, once measured. */
  const drawn = new Map<string, Anchor>();
  const anchorOf = (id: string): Anchor | null => {
    const box = boxes.get(id) ?? boxes.get(copies.get(id) ?? "");
    if (box) return { group: id, middle: boxMiddle(box) };
    const known = drawn.get(id);
    if (known) return known;
    const group = moverOf(motion.groups, id);
    const own = group && boxes.get(group.id);
    if (!group || !own) return null;
    const now = measure?.([id]);
    // While none of it shows, the group's middle stands in, and keeps standing in: a frame that set
    // out from it and then switched to the part would jump by the gap between the two.
    if (!now) {
      const stand = { group: group.id, middle: boxMiddle(own) };
      drawn.set(id, stand);
      return stand;
    }
    // Where the part stands now, taken back by its group's move at that moment, is where it is drawn.
    const found = { group: group.id, middle: movedPoint(undo(moveOf(group.id, now.seconds)), moved(now.middle, (at) => at * 1000)) };
    drawn.set(id, found);
    return found;
  };
  return (id, seconds) => {
    const anchor = anchorOf(id);
    return anchor && movedPoint(moveOf(anchor.group, seconds), anchor.middle).map((at) => at / 1000);
  };
}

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

/** The seconds of the cycle a shot frames its step's parts at, so they stay in the picture all the way. */
const momentsOf = ({ start, end }: StepTime) => [start, (start + end) / 2, end];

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
    const base = stage.shotOf(paths, shot.from, time && momentsOf(time)) ?? stage.shotOf([], shot.from);
    return base && ((u) => shotPose(base, shot.move, u, sky));
  });
  return frames.every((frame) => frame !== null) ? (frames as ShotFrame[]) : null;
}

/**
 * One pass of a tour: the shots it plays, by their place in the tour, after a still first one that
 * holds the camera where it stood, and the times of all of them.
 */
export type Pass = { order: number[]; times: TourTimes; hold: CameraPose; transitions: TourTransition[] };

/** A pass from shot `first` on, setting off from `hold`, with the cycle at `from` seconds, or where it should be for the first shot to be on time. */
export function passOf(shots: readonly TourShot[], first: number, timing: Pick<Timing, "times" | "cycle">, hold: CameraPose, from?: number): Pass {
  const order = shots.map((_, index) => index).slice(first);
  const timed = [{ seconds: 0 }, ...order.map((index) => shots[index]!)];
  return { order, times: tourTimes(timed, timing, from ?? tourStart(timed, timing)), hold, transitions: order.map((index) => shots[index]!.transition ?? "glide") };
}

/** What `clearShot` needs to know of the machine: the parts a shot shows and when their step runs, every part that moves or is carried, and its up. */
type Shown = { paths: readonly string[]; time: StepTime; moving: readonly string[]; sky: readonly number[] };

/**
 * `shot`, which shows a step, from the first of `sides` that has what it shows in sight, or from the
 * best one. What stands still in the way even there turns see-through, such as a fence, or a panel
 * right at it. A belt's own frame never does.
 */
export function clearShot(stage: Pick<PreviewHandle, "shotsOf" | "clearWay">, shot: TourShot, sides: readonly TourShot["from"][], { paths, time, moving, sky }: Shown): TourShot {
  const ways = stage.shotsOf(paths, sides, momentsOf(time)).flatMap((base, at) => (base ? [{ from: sides[at]!, poses: [0, 0.5, 1].map((u) => shotPose(base, shot.move, u, sky)) }] : []));
  if (ways.length === 0) return shot;
  const { way, glass } = stage.clearWay(
    ways.map(({ poses }) => poses),
    (time.start + time.end) / 2,
    { paths, open: shot.move === "slide" },
    moving,
  );
  return { ...shot, from: ways[way]!.from, ...(glass.length > 0 && { seeThrough: glass }) };
}

/** How many places along a glide are looked at for a part the camera would fly past. */
const PLACES = 24;

/**
 * `shots` with a cut in place of each glide on which the camera would fly past a part or through one,
 * as `fliesPast` on the 3D view says: a post that sweeps across the picture tells nothing. The way into
 * the first shot stays, as it comes from wherever the camera stands.
 */
export function withCuts(shots: readonly TourShot[], frames: readonly ShotFrame[], timing: Pick<Timing, "times" | "cycle">, fliesPast: PreviewHandle["fliesPast"]): TourShot[] {
  const settled = [...shots];
  for (const [at, shot] of shots.entries()) {
    if (at === 0 || (shot.transition ?? "glide") !== "glide") continue;
    // A cut takes no time, so the shots after it may come sooner.
    const { shots: times, from } = tourTimes(settled, timing, tourStart(settled, timing));
    // The machine stands as it does halfway: it hardly moves in the time of a glide.
    const halfway = timing.cycle > 0 ? (from + (times[at]!.start + times[at]!.arrive) / 2) % timing.cycle : 0;
    const [leaves, comes] = [frames[at - 1]!(1, halfway), frames[at]!(0, halfway)];
    const way = Array.from({ length: PLACES + 1 }, (_, n) => glidePose(leaves, comes, n / PLACES));
    if (fliesPast(way, halfway)) settled[at] = { ...shot, transition: "cut" };
  }
  return settled;
}

/** What a tour shows at one moment of a pass. */
export type Moment = {
  /** Where the camera stands. */
  pose: CameraPose;
  /** The shot on screen, by its place in the tour: the still first one belongs to the shot it glides to. */
  shot: number;
  /** The shot the camera still glides away from, by its place in the tour. Left out once it is there, and for a cut or a fade. */
  leaves?: number;
  /** How far through that shot the camera is, from 0 to 1, its glide in included. */
  through: number;
  /** Where the cycle stands, in seconds. */
  playhead: number;
  /** How dark the picture is, from 0 to 1: dark halfway through a fade, while the camera jumps. */
  dark: number;
};

/**
 * What a pass shows `t` seconds in: the cycle, and the camera, on its way to a shot as its transition
 * says or moving through it as the shot's frame says. A glide swings the camera there; a cut is
 * there at once; a fade darkens the picture, jumps while it is dark, and lightens it again on the new
 * shot, whose words show from then. With `still`, a glide cuts too, and the camera holds still in
 * each shot.
 */
export function momentOf(pass: Pass, t: number, frames: readonly ShotFrame[], { cycle }: Pick<Timing, "cycle">, still: boolean): Moment {
  const { times, order, hold } = pass;
  const playhead = cycle > 0 ? (times.from + t) % cycle : 0;
  const poseOf = (at: number, u: number): CameraPose => (at === 0 ? hold : frames[order[at - 1]!]!(still ? 0.5 : u, playhead));
  const at = Math.max(0, shotAt(times, t));
  const time = times.shots[at]!;
  const u = time.end > time.arrive ? Math.min(1, Math.max(0, (t - time.arrive) / (time.end - time.arrive))) : 1;
  // How far along the way in it is, from 0 to 1, while it goes into a shot.
  const way = at > 0 && t < time.arrive ? (t - time.start) / (time.arrive - time.start) : null;
  const fade = way !== null && pass.transitions[at - 1] === "fade";
  // Until a fade is dark, the shot before still shows.
  const shown = fade && way < 0.5 ? at - 1 : at;
  const glides = way !== null && !fade && !still;
  return {
    pose: fade ? poseOf(shown, shown < at ? 1 : 0) : glides ? glidePose(poseOf(at - 1, 1), poseOf(at, 0), way) : poseOf(at, u),
    shot: order[Math.max(0, shown - 1)] ?? 0,
    ...(glides && at > 1 && { leaves: order[at - 2]! }),
    // The shot before stays done while it still shows through a fade.
    through: at === 0 ? 0 : shown < at ? 1 : time.end > time.start ? Math.min(1, Math.max(0, (t - time.start) / (time.end - time.start))) : 1,
    playhead,
    dark: fade ? 1 - Math.abs(1 - 2 * way) : 0,
  };
}

/**
 * What is see-through at a moment: the glass of the shot on screen, and on a glide still that of the
 * shot it leaves, as the camera sets off from behind it. `glassOf` gives a shot's, by its place in the
 * tour.
 */
export function glassAt({ shot, leaves }: Pick<Moment, "shot" | "leaves">, glassOf: (shot: number) => readonly string[] | null): readonly string[] | null {
  const glass = glassOf(shot);
  const left = leaves === undefined ? null : glassOf(leaves);
  return left && glass ? [...new Set([...left, ...glass])] : (left ?? glass);
}

/**
 * Where the camera stands, and the cycle, at three moments of the shot at `k` in `pass`: as the
 * camera gets there, halfway through, and as it ends. What is in the way of the shot is found at
 * these, so it stays see-through for the whole shot.
 */
export function shotViews(pass: Pass, k: number, frames: readonly ShotFrame[], timing: Pick<Timing, "cycle">, still: boolean): { pose: CameraPose; at: number }[] {
  const time = pass.times.shots[k + 1];
  if (!time) return [];
  return [time.arrive, (time.arrive + time.end) / 2, Math.max(time.arrive, time.end - 1e-3)].map((t) => {
    const { pose, playhead } = momentOf(pass, t, frames, timing, still);
    return { pose, at: playhead };
  });
}
