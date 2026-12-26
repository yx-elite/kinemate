import { boxMiddle, type DrawnBox, type Group, type Part, type PartPair, type PartsMatch, type Up } from "@kinemate/schema";
import { after, cross, dot, isStill, jointMove, minus, type Move, movedPoint, type Point, shift, STILL, turned, undo, unit } from "@kinemate/schema/moves";
import type { PartList } from "./part-tree.ts";

/** Two places this near, in mm, are one: a drawing and a number read off it never agree to the last digit. */
export const NEAR = 1;
/** Two parts whose boxes are this near, in mm, touch: boxes are drawn with small gaps. */
const TOUCH = 5;

/** A slide or turn. */
export type Mover = Exclude<Group, { kind: "carried" }>;

/** The parts of a list, found by their own path or by one of a sub-assembly that holds them. */
export type PartIndex = {
  part: ReadonlyMap<string, Part>;
  /** The paths of the parts at or inside `path`. */
  under: (path: string) => readonly string[];
  /** The parts and sub-assemblies right inside `path`. */
  kids: (path: string) => readonly string[];
};

/** The path of what holds `path`, or undefined at the top. */
export const holderOf = (path: string): string | undefined => (path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : undefined);

export function indexParts(list: PartList): PartIndex {
  const under = new Map<string, string[]>();
  const kids = new Map<string, Set<string>>();
  for (const { path } of list.parts) {
    under.set(path, [path]);
    for (let inside = path, holder = holderOf(path); holder !== undefined; inside = holder, holder = holderOf(holder)) {
      under.set(holder, under.get(holder) ?? []);
      under.get(holder)!.push(path);
      kids.set(holder, (kids.get(holder) ?? new Set()).add(inside));
    }
  }
  return { part: new Map(list.parts.map((part) => [part.path, part])), under: (path) => under.get(path) ?? [], kids: (path) => [...(kids.get(path) ?? [])] };
}

/**
 * The fewest paths that name `parts`, the biggest first. A sub-assembly stands for its parts when all of
 * them are among `parts`, or with `most`, more than half of them.
 */
export function named(parts: Iterable<string>, index: PartIndex, { most = false } = {}): string[] {
  const all = new Set(parts);
  const known = new Map<string, boolean>();
  const stands = (path: string) => {
    if (!known.has(path)) known.set(path, index.under(path).filter((part) => all.has(part)).length > (index.under(path).length - (most ? 0 : 1)) / (most ? 2 : 1));
    return known.get(path)!;
  };
  const names = new Set<string>();
  for (const part of all) {
    let name = part;
    for (let holder = holderOf(name); holder !== undefined && stands(holder); holder = holderOf(name)) name = holder;
    names.add(name);
  }
  return [...names].sort((a, b) => index.under(b).length - index.under(a).length || a.localeCompare(b, "en", { numeric: true }));
}

/** What became of a part of the older revision: `now` is the part it is in the newer one, if any, and `went` the move that took it there. */
export type Fate = { old: Part; now?: Part; pair?: PartPair; went: Move };

/** What became of every part of the older revision, by its old path. */
export function fatesOf(match: PartsMatch, find: (old: string) => string | null, older: PartIndex, newer: PartIndex): Map<string, Fate> {
  const pairs = new Map(match.parts.map((pair) => [pair.old, pair]));
  return new Map(
    [...older.part.values()].map((old) => {
      const [path, pair] = [find(old.path), pairs.get(old.path)];
      const now = path === null ? undefined : newer.part.get(path);
      const by = pair?.moved?.by ?? [0, 0, 0];
      const went = now && pair?.moved?.turned ? after(rows(now.transform), undo(rows(old.transform))) : shift([match.shift[0] + by[0], match.shift[1] + by[1], match.shift[2] + by[2]]);
      return [old.path, { old, went, ...(now && { now }), ...(pair && { pair }) }];
    }),
  );
}

/** A part list's place, 16 numbers column by column, as a move. */
const rows = (placed: readonly number[]): Move => [0, 1, 2].flatMap((row) => [0, 1, 2, 3].map((column) => placed[column * 4 + row]!));

/** Whether `move` turns what it moves. */
export const turns = (move: Move) => !isStill(after(shift([-move[3]!, -move[7]!, -move[11]!]), move));

/** Two ways this near are one, as the sine of the angle between them: about half a degree. */
const SAME_WAY = 0.01;
const apart = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** Whether two moves put each of `points` in the same place. */
export const agree = (a: Move, b: Move, points: readonly Point[]) => points.every((point) => apart(movedPoint(a, point), movedPoint(b, point)) <= NEAR);
const corners = ([low, high]: DrawnBox): Point[] => [0, 1, 2, 3, 4, 5, 6, 7].map((corner) => [corner & 1 ? high[0] : low[0], corner & 2 ? high[1] : low[1], corner & 4 ? high[2] : low[2]]);

/** Whether `way` took a part where it went. A part that didn't turn can still lie on the line the others turned about. */
export const follows = ({ old, pair, went }: Fate, way: Move) => agree(way, went, pair?.moved?.turned ? corners(old.box) : [old.center]);

/** The different moves of `fates`, the one of the most parts first, and of two a turn: a round part that turned with the others only says where its middle went. */
export function waysOf(fates: readonly Fate[]): Move[] {
  const same = Map.groupBy(fates, ({ went }) => went.map((value) => value.toFixed(4)).join(" "));
  return [...same.values()].sort((a, b) => b.length - a.length || Number(b[0]!.pair?.moved?.turned ?? false) - Number(a[0]!.pair?.moved?.turned ?? false)).map(([fate]) => fate!.went);
}

/** A move of more than half of some parts is among this many that are tried. */
const TRIED = 20;
/**
 * The one move that took most of `fates` to their new places, as one rigid body, or undefined when no
 * move did it for more than half of them. A part that only got a new shape says where its box went. Of
 * two that took as many, one of `known` counts, such as the move of what holds them.
 */
export function wayOfMost(fates: readonly Fate[], known: readonly Move[] = []): Move | undefined {
  const here = fates.filter(({ now }) => now);
  const counted = [...known, ...waysOf(here).slice(0, TRIED)].map((way) => ({ way, count: here.filter((fate) => follows(fate, way)).length }));
  const best = counted.reduce<{ way: Move; count: number } | undefined>((most, one) => (most && most.count >= one.count ? most : one), undefined);
  return best && best.count * 2 > here.length ? best.way : undefined;
}

/** The 48 ways to turn a box onto its own axes, half of them mirrored. Those that keep `up` up come first, the turns before the mirrors: nobody lays a unit on its side as easily. */
function quarterTurns(up: Up): Move[] {
  const orders = [[0, 1, 2], [1, 2, 0], [2, 0, 1], [0, 2, 1], [2, 1, 0], [1, 0, 2]];
  const turns = orders.flatMap((order) => [1, -1].flatMap((x) => [1, -1].flatMap((y) => [1, -1].map((z): Move => order.flatMap((column, row) => [0, 1, 2, 3].map((at) => (at === column ? [x, y, z][row]! : 0)))))));
  const height = up === "z" ? 10 : 5;
  const rank = (turn: Move) => (isStill(turn) ? 0 : (turn[height] === 1 ? 1 : 3) + Number(isMirror(turn)));
  return turns.sort((a, b) => rank(a) - rank(b));
}
/** Whether `move` makes a left hand of a right one. */
const isMirror = (move: Move) => dot(turned(move, [1, 0, 0]), cross(turned(move, [0, 1, 0]), turned(move, [0, 0, 1]))) < 0;

/** Parts that stand this share as well as before as they do the best other way weren't turned: some of them only moved. */
const AS_WELL = 0.9;
/** Of ways that fit this nearly the same, the likelier one counts: the middles of two parts say no more. */
const JUST_AS_WELL = 0.99;
/**
 * How parts that each went another way were turned or mirrored together, when none of them says so: a
 * plain block looks the same turned half round, but where they stand beside each other changed. It is
 * `clear` when they stand beside each other as that says. Undefined when they stand as they did, or on one spot.
 */
export function turnedTogether(fates: readonly Fate[], up: Up): { move: Move; clear: boolean } | undefined {
  const places = fates.flatMap(({ now, old, went }) => (now ? [[old.center, movedPoint(went, old.center)] as const] : []));
  const middles = [0, 1].map((end) => [0, 1, 2].map((axis) => places.reduce((sum, place) => sum + place[end]![axis]!, 0) / places.length)) as unknown as [Point, Point];
  const around = places.map(([was, is]) => [minus(was, middles[0]), minus(is, middles[1])] as const);
  /** How well they stand after `turn`: the more, the better, up to `whole`. */
  const fit = (turn: Move) => around.reduce((sum, [was, is]) => sum + dot(turned(turn, was), is), 0);
  const whole = around.reduce((sum, [was, is]) => sum + Math.sqrt(dot(was, was) * dot(is, is)), 0);
  const tried = quarterTurns(up).map((turn) => ({ turn, fit: fit(turn) }));
  const most = Math.max(...tried.map((one) => one.fit));
  if (most < NEAR || fit(STILL) >= AS_WELL * most) return undefined;
  const best = tried.find((one) => one.fit >= most * JUST_AS_WELL)!;
  // The middle one along each axis, so a part that stands elsewhere doesn't count.
  const by = [0, 1, 2].map((axis) => places.map(([was, is]) => is[axis]! - turned(best.turn, was)[axis]!).sort((a, b) => a - b)[places.length >> 1]!) as unknown as Point;
  return { move: after(shift(by), best.turn), clear: most >= AS_WELL * whole };
}

/** The way a slide goes or a turn turns after `move`. In a mirror a turn goes round the other way. */
export const axisAfter = ({ kind, axis }: { kind?: string; axis: Point }, move: Move): [number, number, number] => {
  const now = wayAfter(move, axis);
  return kind === "turn" && isMirror(move) ? (now.map((value) => -value + 0) as [number, number, number]) : now;
};

/**
 * How far `move` took a slide or turn along its own travel, in mm or degrees, and how much of that is a
 * mm (`mm`) where it went furthest. Undefined when it stayed, went another way more, or points another
 * way now. `box` is the one around its parts, before the move.
 */
export function alongTravel(group: Mover, move: Move, box: DrawnBox): { by: number; mm: number } | undefined {
  const axis = unit(group.axis);
  if (apart(turned(move, axis), axis) > SAME_WAY) return undefined;
  const middle = boxMiddle(box);
  const by = group.kind === "slide" ? dot(minus(movedPoint(move, middle), middle), axis) : angleAbout(axis, move);
  const along = jointMove({ ...group, modelledAt: 0 }, by);
  const furthest = (a: Move, b: Move) => Math.max(...corners(box).map((corner) => apart(movedPoint(a, corner), movedPoint(b, corner))));
  const went = furthest(along, STILL);
  return went < NEAR || furthest(along, move) > went ? undefined : { by, mm: Math.abs(by) / went };
}

/** How far `move` turns about the way `axis`, in degrees from -180 to 180. */
function angleAbout(axis: Point, move: Move): number {
  const across = unit(cross(axis, Math.abs(axis[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]));
  const now = turned(move, across);
  return (Math.atan2(dot(axis, cross(across, now)), dot(across, now)) * 180) / Math.PI;
}

export const round = (value: number, digits: number) => Number(value.toFixed(digits)) + 0;
/** `point` after `move`, with so many `digits` after the point, and untouched when nothing moved. */
export const pointAfter = (move: Move, point: Point, digits = 3): [number, number, number] => (isStill(move) ? [...point] : (movedPoint(move, point).map((value) => round(value, digits)) as [number, number, number]));
/** The way `way` points after `move`, and untouched when nothing turned. */
export const wayAfter = (move: Move, way: Point): [number, number, number] => {
  const now = turned(move, way);
  return apart(now, way) < 1e-9 ? [...way] : (now.map((value) => round(value, 6)) as [number, number, number]);
};

/** The box around `parts`: a point at 0 for none. */
export function boxOf(parts: readonly Part[]): DrawnBox {
  const end = (corner: 0 | 1, pick: (a: number, b: number) => number) =>
    parts.map(({ box }) => box[corner]).reduce((so, point) => [pick(so[0], point[0]), pick(so[1], point[1]), pick(so[2], point[2])], parts[0]?.box[corner] ?? [0, 0, 0]);
  return [end(0, Math.min), end(1, Math.max)];
}

/** The box around `box` after `move`. */
export function boxAfter(move: Move, box: DrawnBox): DrawnBox {
  const points = corners(box).map((corner) => movedPoint(move, corner));
  return [0, 1].map((end) => [0, 1, 2].map((axis) => Math[end ? "max" : "min"](...points.map((point) => point[axis]!)))) as unknown as DrawnBox;
}

/** Something new this many times as long as what stood there is no new size of it. */
const MUCH_BIGGER = 4;
/** Whether what has the box `now` stands where something with the box `old` stood: the middle of one lies in the other. */
export function inPlaceOf(old: DrawnBox, now: DrawnBox): boolean {
  const holds = ([low, high]: DrawnBox, point: Point) => point.every((value, axis) => value >= low[axis]! - TOUCH && value <= high[axis]! + TOUCH);
  const [was, is] = [old, now].map(([low, high]) => minus(high, low)) as [Point, Point];
  return holds(old, boxMiddle(now)) || (holds(now, boxMiddle(old)) && is.every((side, axis) => side <= MUCH_BIGGER * was[axis]! + TOUCH));
}

/** Whether the boxes of two parts touch. */
export const touch = ({ box: a }: { box: DrawnBox }, { box: b }: { box: DrawnBox }): boolean => a[0][0] <= b[1][0] + TOUCH && b[0][0] <= a[1][0] + TOUCH && a[0][1] <= b[1][1] + TOUCH && b[0][1] <= a[1][1] + TOUCH && a[0][2] <= b[1][2] + TOUCH && b[0][2] <= a[1][2] + TOUCH;

/** Puts `items` into groups: two that are `together` are in one, and so is everything between them. */
export function grouped<T>(items: Iterable<T>, together: (a: T, b: T) => boolean): T[][] {
  const left = new Set(items);
  const groups: T[][] = [];
  for (const first of left) {
    left.delete(first);
    const group = [first];
    // `group` grows on the way.
    for (const one of group) {
      for (const other of left) {
        if (!together(one, other)) continue;
        left.delete(other);
        group.push(other);
      }
    }
    groups.push(group);
  }
  return groups;
}
