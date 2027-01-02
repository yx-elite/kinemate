import type { Item } from "./corners.ts";
import { add, back, cross, direction, dot, point, type Vec } from "./matrix.ts";
import type { Copy, Hole, Part, Port } from "./resolve.ts";

// The holes that screws and pins need in the two parts they join, as ports of those parts.

/** The way a key or a spanner needs over a head or a nut, mm. */
export const KEY = 30;
/** Faces this near touch, in mm. */
export const TOUCH = 0.05;
/** One side of a joint: the part, which copy and which port of it were named. */
export type Side = { part: Part; copy: string | null; port: Port | null };
/** One screw: where the two parts meet, the way from its head to its tip, and the copies it goes through and into. */
export type Spot = { at: Vec; way: Vec; through: Copy; into: Copy; grip: number; deep: number; /** What covers its head once all is together: this screw goes in before that part. */ covered?: string; /** Of the two pins that place a part: whether it is the second, and the way from it to the first, or of one alone the way to what it turns about. */ pair?: { second: boolean; toward: Vec | null } };
/** The holes of one entry in one part, and the screws themselves. */
export type Fastened = { holes: { part: string; port: Port }[]; screws: { item: Item["item"] | "hex_nut" | "dowel_pin" | "locating_pin"; with: Record<string, string | number>; places: Seat[] }[]; /** What should be said of it. */ note?: string };
export type Seat = { at: Vec; out: Vec; on: string; along?: Vec };

export type HoleAt = { copy: Copy; spot: Vec; /** Out of the hole, in the machine. */ out: Vec };
/** The ports that stand for an entry's holes in one part, one for each side they are drilled from. Every copy of the part needs the same ones. */
export function portsFor(name: string, side: Side, at: readonly HoleAt[], hole: Hole, { fit = null, controls = [], along: aimed }: Partial<Pick<Port, "fit" | "controls">> & { /** The way a long hole runs, in the machine. */ along?: (copy: Copy) => Vec } = {}): { part: string; port: Port }[] {
  const ways: { out: Vec; sets: Map<string, Vec[]> }[] = [];
  for (const { copy, spot, out } of at) {
    const facing = direction(back(copy.place), out);
    let way = ways.find((one) => dot(one.out, facing) > 0.999);
    if (!way) ways.push((way = { out: facing, sets: new Map() }));
    way.sets.set(copy.id, [...(way.sets.get(copy.id) ?? []), point(back(copy.place), spot)]);
  }
  const same = (a: readonly Vec[], b: readonly Vec[]) => a.length === b.length && a.every((spot) => b.some((other) => Math.hypot(...add(spot, other, -1)) < TOUCH));
  return ways.map(({ out, sets }, k) => {
    const [spots, ...others] = [...sets.values()] as [Vec[], ...Vec[][]];
    if (others.some((set) => !same(spots, set)) || sets.size < side.part.copies.length) throw new Error(`the copies of "${side.part.id}" would need different holes: make them parts of their own, or screw each in the same way`);
    const aims = aimed ? [...sets.keys()].map((id) => { const copy = at.find((one) => one.copy.id === id)!.copy; return direction(back(copy.place), aimed(copy)); }) : [];
    if (aims.some((one) => Math.abs(dot(one, aims[0]!)) < 0.9999)) throw new Error(`the copies of "${side.part.id}" would need different holes: make them parts of their own, or pin each in the same way`);
    const along: Vec = aims[0] ?? (Math.abs(out[0]) > 0.5 ? [0, 1, 0] : [1, 0, 0]);
    const middle = [0, 1, 2].map((j) => (Math.min(...spots.map((spot) => spot[j]!)) + Math.max(...spots.map((spot) => spot[j]!))) / 2) as Vec;
    return { part: side.part.id, port: { name: k === 0 ? name : `${name}_${"bcdef"[k - 1]}`, at: middle, out, along, spots, pattern: patternOf(spots, middle, along, cross(out, along)), hole, fit, datum: null, controls, ra: null } };
  });
}

/** How the drawing says them: as a bolt circle or a grid, when they are one. */
function patternOf(spots: readonly Vec[], middle: Vec, along: Vec, across: Vec): Port["pattern"] {
  if (spots.length < 2) return null;
  const at = spots.map((spot) => [dot(add(spot, middle, -1), along), dot(add(spot, middle, -1), across)] as const);
  const lines = (k: 0 | 1) => [...new Set(at.map((spot) => Math.round(spot[k] * 20) / 20))].sort((a, b) => a - b);
  const [us, vs] = [lines(0), lines(1)];
  const even = (list: readonly number[]) => list.every((x, k) => k < 2 || Math.abs(x - list[k - 1]! - (list[1]! - list[0]!)) < TOUCH * 2);
  if (us.length * vs.length === spots.length && even(us) && even(vs)) return { kind: "grid", n: [us.length, vs.length], pitch: [us.length > 1 ? us[1]! - us[0]! : 0, vs.length > 1 ? vs[1]! - vs[0]! : 0] };
  const r = Math.hypot(...at[0]!);
  return spots.length > 2 && at.every((spot) => Math.abs(Math.hypot(...spot) - r) < TOUCH) ? { kind: "circle", n: spots.length, d: Number((2 * r).toFixed(2)) } : null;
}

export const opposite = (way: Vec) => way.map((x) => -x || 0) as Vec;
export const atOf = (spots: readonly Spot[], side: "through" | "into", to = 0): HoleAt[] => spots.map((spot) => ({ copy: spot[side], spot: add(spot.at, spot.way, to), out: opposite(spot.way) }));
