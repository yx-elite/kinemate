import { EYE_HEIGHT, inside, type ShotWalk, WALK_POINTS, type WalkPoint } from "@kinemate/schema";
import { walked, type WalkWay, walkWay } from "@kinemate/viewer";
import { type Point, pointInMm, wayOf } from "./tour-path";

/** How fast someone goes on a first walk at most, in metres a second: a slow stroll, as a film camera is carried. */
const PACE = 0.7;
/** How far before what it looks at a first walk ends, in metres, but never more than this share of the way there. */
const SHORT = { metres: 1.5, share: 0.4 };
/** How far before the first thing in its way it ends instead. */
const CLEAR = 0.8;
/** How far a first walk goes at least, and one more point after the last, in metres. */
const LEAST = 1;
const FURTHER = 1.5;
/** How far apart the places are at which a walk is looked at for what stands in its way, in metres. */
const STRIDE = 0.25;
/** Things met less than this apart, in metres, are one place where a walk goes through something. */
const TOGETHER = 1;
/** A walk split closer than this share of its way to a point is split at that point. */
const AT_POINT = 0.02;
/** Two places nearer than this, in metres, have no way from one to the other: a view from right above still has a little. */
const NO_WAY = 1e-6;
/** How far a walker's head goes on over their eyes, in metres. */
const OVER_EYES = 0.1;

/** How tall someone is, in metres, whose eyes are `eye` mm over the floor. */
export const tallOf = (eye: number) => eye / 1000 + OVER_EYES;

/** Places on the floor all along `way`, close enough together that nobody steps past a thing between two. */
export const strides = (way: WalkWay): Point[] => {
  const count = Math.max(1, Math.ceil(way.length / STRIDE));
  return Array.from({ length: count + 1 }, (_, n) => way.at(n / count).toArray());
};

/**
 * The walk a shot starts with: straight on from `feet` to `toward`, both on the floor in metres, and at
 * an easy pace for `seconds`. It ends a little before what it goes to, or before the first thing in the way of
 * someone `tall` metres high, which `meets` finds: the number of the place among those given, or undefined.
 * With more way than time it starts nearer. At both points it looks at `looks`, or straight ahead without it.
 */
export function firstWalk(feet: Point, toward: Point, seconds: number, looks: string | undefined, meets: (places: readonly Point[], tall: number) => number | undefined): ShotWalk {
  const far = Math.hypot(...feet.map((at, axis) => toward[axis]! - at));
  // Right over it there is no way ahead: any will do.
  const ahead = feet.map((at, axis) => (far > NO_WAY ? (toward[axis]! - at) / far : axis === 0 ? 1 : 0));
  const on = (metres: number): Point => [0, 1, 2].map((axis) => feet[axis]! + ahead[axis]! * metres) as Point;
  const most = Math.max(LEAST, far - Math.min(SHORT.metres, far * SHORT.share));
  const met = meets(strides(walkWay([feet, on(most)])), tallOf(EYE_HEIGHT.usual));
  const free = met === undefined ? most : met * STRIDE - CLEAR;
  const end = free >= LEAST ? free : most;
  const start = Math.max(0, end - Math.max(LEAST, seconds * PACE));
  return { points: [start, end].map((metres) => ({ at: pointInMm(on(metres)), ...(looks && { looks }) })), eye: EYE_HEIGHT.usual };
}

const withPoints = (walk: ShotWalk, points: readonly WalkPoint[]): ShotWalk => ({ ...walk, points: [...points] });

/** `walk` with its point of the number `n` at `at`, in metres. */
export const movePoint = (walk: ShotWalk, n: number, at: Point): ShotWalk => withPoints(walk, walk.points.map((point, of) => (of === n ? { ...point, at: pointInMm(at) } : point)));

/** `walk` with its point of the number `n` looking at `looks`, or straight ahead without it. */
export const turnPoint = (walk: ShotWalk, n: number, looks: string | undefined): ShotWalk => withPoints(walk, walk.points.map(({ at, ...point }, of) => (of !== n ? { at, ...point } : { at, ...(looks && { looks }) })));

export const canAddPoint = ({ points }: ShotWalk) => points.length < WALK_POINTS.most;
export const canRemovePoint = ({ points }: ShotWalk) => points.length > WALK_POINTS.least;

/** `walk` with one more point at `at`, in metres, after the one of the number `n`. It looks where that one does. */
export function addPoint(walk: ShotWalk, n: number, at: Point): ShotWalk {
  if (!canAddPoint(walk)) return walk;
  return withPoints(walk, [...walk.points.slice(0, n + 1), { ...walk.points[n]!, at: pointInMm(at) }, ...walk.points.slice(n + 1)]);
}

/** `walk` with one more point a few steps straight on from its last. */
export function goFurther(walk: ShotWalk): ShotWalk {
  const way = wayOf(walk);
  const [last, before] = [way.at(1), way.at(1 - 1e-3)];
  const ahead = last.clone().sub(before);
  if (ahead.length() < 1e-9) ahead.set(1, 0, 0);
  return addPoint(walk, walk.points.length - 1, last.addScaledVector(ahead.normalize(), FURTHER).toArray());
}

/** Which way an arrow key moves a point, 1 metre long on the floor, as you look now from over `from` to over `to`: up is away from you. Null for any other key. */
export function stepOnFloor(key: string, from: Point, to: Point, sky: readonly number[]): Point | null {
  const by = { ArrowUp: [1, 0], ArrowDown: [-1, 0], ArrowRight: [0, 1], ArrowLeft: [0, -1] }[key];
  if (!by) return null;
  const way = to.map((at, axis) => at - from[axis]!);
  const long = Math.hypot(...way);
  const [x, y, z] = long > NO_WAY ? (way.map((at) => at / long) as Point) : ([1, 0, 0] as Point);
  const right = [y * sky[2]! - z * sky[1]!, z * sky[0]! - x * sky[2]!, x * sky[1]! - y * sky[0]!];
  return [x, y, z].map((at, axis) => at * by[0]! + right[axis]! * by[1]!) as Point;
}

export const removePoint = (walk: ShotWalk, n: number): ShotWalk => (canRemovePoint(walk) ? withPoints(walk, walk.points.filter((_, of) => of !== n)) : walk);

/** Where between its points, from 0 to 1, each of the handles that add one stands: halfway from one to the next. */
export const between = ({ shares }: WalkWay): number[] => shares.slice(1).map((share, n) => (shares[n]! + share) / 2);

/** What a walk looks at a share `u` (0 to 1) through its time: what the point nearest to there looks at, or undefined for straight ahead. */
export function looksAt(walk: ShotWalk, u: number): string | undefined {
  const [{ shares }, share] = [wayOf(walk), walked(u)];
  const nearest = shares.reduce((best, at, n) => (Math.abs(at - share) < Math.abs(shares[best]! - share) ? n : best), 0);
  return walk.points[nearest]!.looks;
}

/** The two walks that `walk` is, split where it got to a share `u` through its time. */
export function splitWalk(walk: ShotWalk, u: number): readonly [ShotWalk, ShotWalk] {
  const [way, share] = [wayOf(walk), walked(u)];
  const near = way.shares.findIndex((at, n) => n > 0 && n < way.shares.length - 1 && Math.abs(at - share) < AT_POINT);
  const looks = looksAt(walk, u);
  const middle: WalkPoint = near >= 0 ? walk.points[near]! : { at: pointInMm(way.at(share).toArray()), ...(looks && { looks }) };
  const [first, last] = [walk.points.filter((_, n) => n !== near && way.shares[n]! < share), walk.points.filter((_, n) => n !== near && way.shares[n]! >= share)];
  return [withPoints(walk, [...first, middle]), withPoints(walk, [middle, ...last])];
}

/** Something a walk goes through: the part or sub-assembly, and what share of the way lies before it. */
export type Bump = { path: string; share: number };
/** A place where a walk goes through things: what share of the way lies before it, and what they are, the first one met first. */
export type Spot = { share: number; paths: string[] };

/**
 * The things in the way of a walk along `way`: `meets` finds those among some places on the floor, in metres,
 * with the cycle at a time. The machine moves meanwhile, so each part of the way is looked at as the
 * machine stands then: `at` are the times as the walk starts, halfway, and as it ends.
 */
export function bumpsOf(way: WalkWay, at: readonly [number, number, number], meets: (places: readonly Point[], at: number) => readonly { path: string; near: number }[]): Bump[] {
  if (way.length === 0) return [];
  const places = strides(way);
  const count = places.length - 1;
  const [early, late] = [Math.round(count / 4), Math.round((count * 3) / 4)];
  const met = new Map<string, number>();
  // Each part has a stretch of its own, also on a walk of one or two places, where they lie over each other.
  for (const [n, [from, to]] of ([[0, Math.max(early, 1)], [early, late], [Math.min(late, count - 1), count]] as const).entries()) {
    for (const { path, near } of meets(places.slice(from, to + 1), at[n]!)) if (!met.has(path)) met.set(path, (from + near + 0.5) / count);
  }
  return [...met].map(([path, share]) => ({ path, share })).sort((a, b) => a.share - b.share);
}

/** The places where a walk of `length` metres goes through things, without those the shot looks through already, at `glass`. */
export function spotsOf(bumps: readonly Bump[], length: number, glass: readonly string[]): Spot[] {
  const seen = (path: string) => glass.some((through) => inside(path, through));
  const spots: (Spot & { last: number })[] = [];
  for (const { path, share } of bumps) {
    if (seen(path)) continue;
    const spot = spots.at(-1);
    if (spot && (share - spot.last) * length <= TOGETHER) {
      spot.paths.push(path);
      spot.last = share;
    } else spots.push({ share, paths: [path], last: share });
  }
  return spots.map(({ share, paths }) => ({ share, paths }));
}
