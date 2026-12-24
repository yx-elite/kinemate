import { boxMiddle, carriedThings, dollyOf, type DrawnBox, movedPoint, moverOf, placesOf, type PlayedMotion, type ShotCamera, STILL, type Timing, type TourShot } from "@kinemate/schema";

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
    return anchor && (anchor.group ? movedPoint(moveOf(anchor.group, seconds), anchor.middle) : anchor.middle).map((at) => at / 1000);
  };
}

/** `camera` moved by `by`, in mm, as a whole. */
export function movedAs(camera: ShotCamera, by: readonly number[]): ShotCamera {
  const point = ([x, y, z]: ShotCamera["start"]["target"]): ShotCamera["start"]["target"] => [x + by[0]!, y + by[1]!, z + by[2]!];
  const pose = ({ position, target }: ShotCamera["start"]) => ({ position: point(position), target: point(target) });
  return { ...camera, start: pose(camera.start), end: pose(camera.end) };
}

/** A moment of a cycle, which says where a thing stands then. */
type When = { follow: Follow | undefined; seconds: number };

/**
 * A shot's own camera, kept for the moment `was`, for the moment `now`: one that follows a thing goes along
 * with it, in whole mm, so the way back gives the same camera. It stays as it is while the thing's place is
 * not known.
 */
export function takenAlong(camera: ShotCamera, was: When, now: When): ShotCamera {
  const [from, to] = [was, now].map(({ follow, seconds }) => (camera.follow === undefined ? null : follow?.(camera.follow, seconds)));
  const by = from && to ? to.map((at, axis) => Math.sign(at - from[axis]!) * Math.round(Math.abs(at - from[axis]!) * 1000)) : [];
  return by.some(Boolean) ? movedAs(camera, by) : camera;
}

/** By how much the camera `now` is `was` gone along with the thing both follow, in mm. Undefined when it is another camera. */
export function wentBy(was: ShotCamera | undefined, now: ShotCamera | undefined): number[] | undefined {
  if (was?.follow === undefined || now?.follow !== was.follow) return undefined;
  const by = now.start.target.map((at, axis) => at - was.start.target[axis]!);
  const numbers = ({ start, end }: ShotCamera) => [start.position, start.target, end.position, end.target].join();
  return numbers(movedAs(was, by)) === numbers(now) ? by : undefined;
}

/** A motion as a camera that follows a thing sees it: when each step starts, and where things stand. */
type Followed = { times: Timing["times"]; follow: Follow };

/**
 * `shots` once the motion `was` became `now`: a camera that follows a thing goes along to where that stands now
 * as the shot's step starts, or at 0 s with none, so it still films the thing. Every other shot is the same object.
 */
export function shotsAlong(shots: readonly TourShot[], was: Followed, now: Followed): TourShot[] {
  return shots.map((shot) => {
    const camera = dollyOf(shot);
    const [before, after] = [was, now].map(({ follow, times }): When => ({ follow, seconds: times.get(shot.step ?? "")?.start ?? 0 }));
    const along = camera && takenAlong(camera, before!, after!);
    return along === camera ? shot : { ...shot, camera: along };
  });
}
