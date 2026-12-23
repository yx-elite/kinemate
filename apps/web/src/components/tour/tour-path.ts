import { type Again, againOf, boxMiddle, carriedThings, dollyOf, type DrawnBox, type Film, type FilmShot, filmOf, goInto, lineAt, movedPoint, moverOf, placesOf, playheadAt, type PlayedMotion, STILL, type ShotCamera, shotAt, type ShotWalk, type StepTime, type Timing, type TourShot, transitionTime, walkOf } from "@kinemate/schema";
import { type CameraPose, dollyPose, FILM_SHAPE, glidePose, type PreviewHandle, SHOT_ROOM, shotPose, walkCamera, type WalkWay, walkWay } from "@kinemate/viewer";

/**
 * Where a shot's camera stands a share `u` (0 to 1) through its move, with the cycle at `playhead`
 * seconds: a shot whose camera follows a thing moves with it as the cycle plays.
 */
export type ShotFrame = (u: number, playhead: number) => CameraPose;

/** A place in the machine's own frame, in metres unless it says otherwise. */
export type Point = CameraPose["position"];
const moved = (point: readonly number[], by: (at: number, axis: number) => number): Point => [by(point[0]!, 0), by(point[1]!, 1), by(point[2]!, 2)];
/** A place as the file keeps it, in whole mm, and as the 3D view has it, in metres. */
export const pointInMm = (point: readonly number[]): Point => moved(point, (at) => Math.round(at * 1000));
export const pointInMetres = (point: readonly number[]): Point => moved(point, (at) => at / 1000);
const metres = ({ position, target }: ShotCamera["start"]): CameraPose => ({ position: pointInMetres(position), target: pointInMetres(target) });
/** A camera at `pose` moved along as a thing goes from the place `from` to `to`. */
export function movedWith({ position, target }: CameraPose, from: readonly number[], to: readonly number[]): CameraPose {
  const by = (at: number, axis: number) => at + to[axis]! - from[axis]!;
  return { position: moved(position, by), target: moved(target, by) };
}
/** A pose of the 3D view, in metres, as a shot's own camera keeps it: in whole mm. */
export const inMm = ({ position, target }: CameraPose): ShotCamera["start"] => ({ position: pointInMm(position), target: pointInMm(target) });

/** What a camera follows or looks at: its middle as drawn, in mm, and the group that moves it, if one does. */
type Anchor = { group?: string; middle: readonly [number, number, number] };

/**
 * Where the middle of what a camera follows or looks at stands at `seconds` into the cycle, in metres in the
 * machine's own frame, or null when it is not known: a group or carried thing by its id, or a part
 * or sub-assembly by its path.
 */
export type Follow = (id: string, seconds: number) => readonly number[] | null;

/** The box as drawn, in mm, of the part or sub-assembly at a path, as the 3D view measures it. Null when the machine has none there. */
export type Measure = (path: string) => DrawnBox | null;

/**
 * Where each group of `motion` stands as the cycle plays, from its box as drawn (mm, by group id): a
 * copy of a carried thing goes by the box of the thing it copies. A part or sub-assembly inside a
 * group goes with that group, from its own box as `measure` gives it, or the group's without one. One
 * that no group moves stands where it is drawn.
 */
export function followOf(motion: PlayedMotion, boxes: ReadonlyMap<string, DrawnBox>, measure?: Measure): Follow {
  const places = placesOf(motion, boxes);
  const moveOf = (group: string, seconds: number) => places.at(seconds).get(group)?.move ?? STILL;
  const copies = new Map(carriedThings(motion.groups).flatMap((thing) => (thing.copyOf === undefined ? [] : [[thing.id, thing.copyOf] as const])));
  /** Each part or sub-assembly followed or looked at, by its path, once measured. */
  const measured = new Map<string, Anchor>();
  const anchorOf = (id: string): Anchor | null => {
    const box = boxes.get(id) ?? boxes.get(copies.get(id) ?? "");
    if (box) return { group: id, middle: boxMiddle(box) };
    const known = measured.get(id);
    if (known) return known;
    const group = moverOf(motion.groups, id)?.id;
    const own = measure?.(id) ?? boxes.get(group ?? "");
    if (!own) return null;
    const found = { ...(group && { group }), middle: boxMiddle(own) };
    measured.set(id, found);
    return found;
  };
  return (id, seconds) => {
    const anchor = anchorOf(id);
    return anchor && pointInMetres(anchor.group ? movedPoint(moveOf(anchor.group, seconds), anchor.middle) : anchor.middle);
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
    return from && now ? movedWith(pose, from, now) : pose;
  };
}

/** The pose `at` of a camera, set for `was` seconds into the cycle, moved along to where what it follows (`id`) stands at `now`. It stays where it is while that is not known. */
export function alongWith(at: ShotCamera["start"], follow: Follow | undefined, id: string, was: number, now: number): ShotCamera["start"] {
  const [from, to] = [follow?.(id, was), follow?.(id, now)];
  return from && to ? inMm(movedWith(metres(at), from, to)) : at;
}

/** Whether a shot's own camera stands in one place, so the shot's move goes through that view. */
export const oneView = ({ start, end, follow }: ShotCamera) => follow === undefined && [...start.position, ...start.target].join() === [...end.position, ...end.target].join();

/** Where a camera at `base` stands a share `u` through `move`. One that holds stands where an orbit is halfway round, as far away as the moves are. */
const movePose = (base: CameraPose, move: TourShot["move"], u: number, sky: readonly number[]) => (move === "hold" ? shotPose(base, "orbit", 0.5, sky) : shotPose(base, move, u, sky));

/** Where a camera that holds still stands for a shot of the parts at `paths` as they are now, looking from the direction `from`. Null when none of them shows. */
export function heldPose(stage: PreviewHandle, paths: readonly string[], from: readonly [number, number, number], sky: readonly number[]): CameraPose | null {
  const base = stage.shotOf(paths, from, [stage.playhead()], FILM_SHAPE);
  return base && movePose(base, "hold", 0, sky);
}

/** The frame of a shot that sets its own camera: from its start to its end, or in one place with its `move` through that view, which it shows halfway. */
function ownFrame(camera: ShotCamera, move: TourShot["move"], anchor: number, sky: readonly number[], follow?: Follow): ShotFrame {
  if (move === "hold" || !oneView(camera)) return cameraFrame(camera, anchor, follow);
  const { position, target } = metres(camera.start);
  const base: CameraPose = { position: moved(target, (at, axis) => at + (position[axis]! - at) / SHOT_ROOM), target };
  return (u) => movePose(base, move, u, sky);
}

/** The way a walk goes on the floor, in metres. */
export const wayOf = ({ points }: ShotWalk): WalkWay => walkWay(points.map(({ at }) => pointInMetres(at)));

/** `walk` with its points on the floor as the machine stands on it now: it may stand higher than when you made the walk. */
export const onFloor = (stage: Pick<PreviewHandle, "floorUnder">, walk: ShotWalk): ShotWalk => ({
  ...walk,
  points: walk.points.map((point) => {
    const at = stage.floorUnder(pointInMetres(point.at));
    return at ? { ...point, at: pointInMm(at) } : point;
  }),
});

/** The frame of a shot whose camera walks: along its points at its eye height, looking at what each point looks at, wherever that stands then. */
export function walkFrame(walk: ShotWalk, sky: readonly number[], follow?: Follow): ShotFrame {
  const camera = walkCamera(wayOf(walk), walk.eye / 1000, sky);
  return (u, playhead) =>
    camera(u, (n) => {
      const { looks } = walk.points[n]!;
      return looks === undefined ? null : (follow?.(looks, playhead) ?? null);
    });
}

/** The seconds of the cycle a shot frames its step's parts at, so they stay in the picture all the way. */
const momentsOf = ({ start, end }: StepTime) => [start, (start + end) / 2, end];

/**
 * The frame of each of `shots`: its own camera, which may walk, or the 3D view's framing of what it shows, its parts
 * or its step's wherever they go during the step, or the whole machine, moved as its move says. `sky`
 * is the machine's up, and `picture` the shape the 3D view frames for: its own box's unless given. Null
 * while no model shows.
 */
export function shotFrames(stage: PreviewHandle, shots: readonly TourShot[], { times }: Pick<Timing, "times">, partsOf: (step: string) => readonly string[], sky: readonly number[], follow?: Follow, picture?: number): ShotFrame[] | null {
  const frames = shots.map((shot): ShotFrame | null => {
    const time = times.get(shot.step ?? "");
    const [walk, own] = [walkOf(shot), dollyOf(shot)];
    if (walk) return walkFrame(onFloor(stage, walk), sky, follow);
    if (own) return ownFrame(own, shot.move, time?.start ?? 0, sky, follow);
    const paths = shot.parts ?? (shot.step ? partsOf(shot.step) : []);
    const base = stage.shotOf(paths, shot.from, time && momentsOf(time), picture) ?? stage.shotOf([], shot.from, undefined, picture);
    return base && ((u) => movePose(base, shot.move, u, sky));
  });
  return frames.every((frame) => frame !== null) ? (frames as ShotFrame[]) : null;
}

/** A shot of a pass, in the pass's own seconds, with its place in the film, by which its frame is known. */
type PassShot = FilmShot<unknown> & { index: number };

/**
 * One pass through a film, as it plays. Its first shot is what the camera comes from: where it stood as
 * the tour started, at `hold`, or the film's last shot as it goes round again. A pass that opens on the
 * film's first shot comes from nowhere.
 */
export type Pass = { shots: PassShot[]; length: number; hold: CameraPose | null };

/** The pass that opens on the first shot of `film`, with no way there, as a video does. */
export const openingPass = ({ shots, length }: Film<unknown>): Pass => ({ shots: shots.map((shot, index) => ({ ...shot, index })), length, hold: null });

/** The same, for a film that goes round again after it: it ends as the camera sets off for the first shot again. */
export function openingRound(film: Film<TourShot>, { cycle }: Pick<Timing, "cycle">): Pass {
  const pass = openingPass(film);
  const { leaves } = againOf(film, cycle);
  Object.assign(pass.shots.at(-1)!, { end: leaves, done: leaves });
  return { ...pass, length: leaves };
}

/** The pass from the shot at `first` on, gone into as `way` says from what shows before it. It ends as the camera sets off for the first shot again. */
function passAfter(before: PassShot, film: Film<TourShot>, first: number, way: Omit<Again, "leaves">, cycle: number, hold: CameraPose | null): Pass {
  const [from, arrive] = [film.shots[first]!, transitionTime(way.transition)];
  const [later, on] = [arrive - from.arrive, way.line - from.line];
  const shots = film.shots.map((shot, index) => ({ ...shot, index, start: shot.start + later, arrive: shot.arrive + later, end: shot.end + later, done: shot.done + later, line: shot.line + on })).slice(first);
  const length = againOf(film, cycle).leaves + later;
  Object.assign(shots[0]!, { ...way, start: 0 });
  Object.assign(shots.at(-1)!, { end: length, done: length });
  return { shots: [before, ...shots], length, hold };
}

/** The pass from the shot at `first` on, setting off from `hold` as that shot says. The cycle is where it should be for the camera to be there on time. */
export function passFrom(film: Film<TourShot>, first: number, hold: CameraPose, { cycle }: Pick<Timing, "cycle">): Pass {
  const from = film.shots[first]!;
  return passAfter({ ...from, index: first, start: 0, arrive: 0, end: 0, done: 0 }, film, first, { transition: from.shot.transition ?? "glide", skips: false, line: from.line }, cycle, hold);
}

/** The pass once the one before it is over: from the film's last shot round to its first again. */
export function passAgain(film: Film<TourShot>, { cycle }: Pick<Timing, "cycle">): Pass {
  const [last, { leaves, ...way }] = [film.shots.at(-1)!, againOf(film, cycle)];
  return passAfter({ ...last, index: film.shots.length - 1, start: last.start - leaves, arrive: last.arrive - leaves, end: 0, done: 0 }, film, 0, way, cycle, null);
}

/** What `clearShot` needs to know of the machine: the parts a shot shows and when their step runs, every part that moves or is carried, and its up. */
type Shown = { paths: readonly string[]; time: StepTime; moving: readonly string[]; sky: readonly number[] };

/**
 * `shot`, which shows a step, from the first of `sides` that has what it shows in sight, or from the
 * best one. What stands still in the way even there turns see-through, such as a fence, or a panel
 * right at it. A belt's own frame never does.
 */
export function clearShot(stage: Pick<PreviewHandle, "shotsOf" | "clearWay">, shot: TourShot, sides: readonly TourShot["from"][], { paths, time, moving, sky }: Shown): TourShot {
  const ways = stage.shotsOf(paths, sides, momentsOf(time)).flatMap((base, at) => (base ? [{ from: sides[at]!, poses: [0, 0.5, 1].map((u) => movePose(base, shot.move, u, sky)) }] : []));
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
 * `shots`, a made tour on its line, with a cut in place of each glide on which the camera would fly past
 * a part or through one, as `fliesPast` on the 3D view says: a post that sweeps across the picture tells
 * nothing. The way into the first shot stays, as it comes from wherever the camera stands. A glide over a
 * part no shot shows is looked at too: a video may play it. One glide a step.
 */
export function* withCuts(shots: readonly TourShot[], frames: readonly ShotFrame[], timing: Pick<Timing, "times" | "cycle">, fliesPast: PreviewHandle["fliesPast"]): Generator<undefined, TourShot[]> {
  const film = filmOf(shots, timing, { skips: false }).shots;
  const cut: number[] = [];
  for (const [at, { transition, start, arrive }] of film.entries()) {
    if (at === 0 || transition !== "glide") continue;
    // The machine stands as it does halfway: it hardly moves in the time of a glide.
    const halfway = playheadAt(lineAt(film, (start + arrive) / 2), timing.cycle);
    const [leaves, comes] = [frames[at - 1]!(1, halfway), frames[at]!(0, halfway)];
    const way = Array.from({ length: PLACES + 1 }, (_, n) => glidePose(leaves, comes, n / PLACES));
    if (fliesPast(way, halfway)) cut.push(at);
    yield;
  }
  return cut.reduce((all, at) => goInto(all, at, "cut", timing), [...shots]);
}

/** What a tour shows at one moment of a pass. */
export type Moment = {
  /** Where the camera stands. */
  pose: CameraPose;
  /** The shot on screen, by its place in the film: where the camera stood as the tour started belongs to the shot it goes to. */
  shot: number;
  /** The shot the camera still glides away from, by its place in the film. Left out once it is there, and for a cut or a fade. */
  leaves?: number;
  /** How far through that shot the camera is, from 0 to 1, its glide in included. */
  through: number;
  /** Where the cycle stands, in seconds. */
  playhead: number;
  /** How dark the picture is, from 0 to 1: dark halfway through a fade, while the camera jumps. */
  dark: number;
};

/** How far through its move the camera of a shot is that holds still, for someone who asked for less motion. */
const HALFWAY = 0.5;

/** How far through its move the camera of `shot` is at `t` seconds, from 0 to 1. */
const throughOf = ({ arrive, done }: Pick<FilmShot<unknown>, "arrive" | "done">, t: number) => (done > arrive ? Math.min(1, Math.max(0, (t - arrive) / (done - arrive))) : 1);

/**
 * What a pass shows `t` seconds in: the cycle, and the camera, on its way to a shot as its transition
 * says or moving through it as the shot's frame says. A glide swings the camera there; a cut is
 * there at once; a fade darkens the picture, jumps while it is dark, and lightens it again on the new
 * shot, whose words show from then. With `still`, a glide cuts too, and the camera holds still in
 * each shot.
 */
export function momentOf({ shots, hold }: Pass, t: number, frames: readonly ShotFrame[], { cycle }: Pick<Timing, "cycle">, still: boolean): Moment {
  const playhead = playheadAt(lineAt(shots, t), cycle);
  const at = Math.max(0, shotAt(shots, t));
  const [before, shot] = [shots[at - 1], shots[at]!];
  /** Where the camera stood before the tour, while that still shows. */
  const held = at === 1 ? hold : null;
  // A camera that is done and holds still leaves what it followed too.
  const poseOf = (one: PassShot, u: number): CameraPose => frames[one.index]!(still ? HALFWAY : u, one.done < one.end && t > one.done ? playheadAt(one.line + one.done - one.arrive, cycle) : playhead);
  const leaving = () => held ?? poseOf(before!, 1);
  const u = throughOf(shot, t);
  // How far along the way in it is, from 0 to 1, while it goes into a shot.
  const way = before && t < shot.arrive ? (t - shot.start) / (shot.arrive - shot.start) : null;
  const fade = way !== null && shot.transition === "fade";
  // Until a fade is dark, the shot before still shows.
  const last = fade && way < 0.5;
  const glides = way !== null && !fade && !still;
  return {
    pose: last ? leaving() : fade ? poseOf(shot, 0) : glides ? glidePose(leaving(), poseOf(shot, 0), way) : poseOf(shot, u),
    shot: last ? before!.index : shot.index,
    ...(glides && !held && { leaves: before!.index }),
    // The shot before stays done while it still shows through a fade.
    through: last ? (held ? 0 : 1) : shot.end > shot.start ? Math.min(1, Math.max(0, (t - shot.start) / (shot.end - shot.start))) : 1,
    playhead,
    dark: fade ? 1 - Math.abs(1 - 2 * way) : 0,
  };
}

/**
 * What is see-through at a moment: the glass of the shot on screen, and on a glide still that of the
 * shot it leaves, as the camera sets off from behind it. `glassOf` gives a shot's, by its place in the
 * film.
 */
export function glassAt({ shot, leaves }: Pick<Moment, "shot" | "leaves">, glassOf: (shot: number) => readonly string[] | null): readonly string[] | null {
  const glass = glassOf(shot);
  const left = leaves === undefined ? null : glassOf(leaves);
  return left && glass ? [...new Set([...left, ...glass])] : (left ?? glass);
}

/** Where a shot's camera stands at one moment, where the cycle does, and how far through its move the camera is, from 0 to 1. */
export type ShotView = { pose: CameraPose; at: number; u: number };

/**
 * Three moments of the shot at `at` in `film`: as the camera gets there, halfway through, and as it ends.
 * What is in the way of the shot is found at these, so it stays see-through for the whole shot.
 */
export function shotViews(film: Film<unknown>, at: number, frames: readonly ShotFrame[], timing: Pick<Timing, "cycle">, still: boolean): ShotView[] {
  const shot = film.shots[at]!;
  const { arrive, end } = shot;
  const pass = openingPass(film);
  return [arrive, (arrive + end) / 2, Math.max(arrive, end - 1e-3)].map((t) => {
    const { pose, playhead } = momentOf(pass, t, frames, timing, still);
    return { pose, at: playhead, u: still ? HALFWAY : throughOf(shot, t) };
  });
}
