import { add, cross, direction, dot, type Matrix, point, unit, type Vec } from "../matrix.ts";
import type { Body } from "./mechanism.ts";

/** A box that may stand at any angle. A line of the sketch is one with no thickness. `round`: a cylinder along its first way, as thick as the other two say. */
export type Solid = { at: Vec; ways: [Vec, Vec, Vec]; half: Vec; round?: boolean };

/** Two ways square to `along` and to each other. */
function across(along: Vec): [Vec, Vec] {
  const side = unit(cross(along, Math.abs(along[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));
  return [side, cross(along, side)];
}

/** The boxes, rounds and lines of a body as drawn. */
export const solidsOf = (body: Pick<Body, "boxes" | "rounds" | "lines">): Solid[] => [
  ...body.rounds.map(({ at, axis, r, long }): Solid => ({ at: add(at, axis, long / 2), ways: [axis, ...across(axis)], half: [long / 2, r, r], round: true })),
  ...body.boxes.map(({ from, to }): Solid => ({ at: middle(from, to), ways: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], half: [(to[0] - from[0]) / 2, (to[1] - from[1]) / 2, (to[2] - from[2]) / 2] })),
  ...body.lines.flatMap((line) =>
    line.slice(1).flatMap((to, k): Solid[] => {
      const way = add(to, line[k]!, -1);
      const long = Math.hypot(...way);
      if (long < 1e-6) return [];
      const along: Vec = [way[0] / long, way[1] / long, way[2] / long];
      return [{ at: middle(line[k]!, to), ways: [along, ...across(along)], half: [long / 2, 0, 0] }];
    }),
  ),
];
export const middle = (a: Vec, b: Vec): Vec => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
export const movedSolid = (move: Matrix, { at, ways, half, round }: Solid): Solid => ({ round, at: point(move, at), ways: ways.map((way) => direction(move, way)) as Solid["ways"], half });

/** How far a solid reaches from its middle along `axis`, as many times as that is long. */
function reach({ ways, half, round }: Solid, axis: Vec): number {
  const along = Math.abs(dot(ways[0], axis));
  if (round) return along * half[0] + half[1] * Math.sqrt(Math.max(0, dot(axis, axis) - along ** 2));
  return along * half[0] + Math.abs(dot(ways[1], axis)) * half[1] + Math.abs(dot(ways[2], axis)) * half[2];
}
const SIGNS = [-1, 1] as const;
/** The ways from the axis of a round out to the corners and the middle of another solid: what stands at its corner is apart along one of them. */
function outOf(round: Solid, other: Solid): Vec[] {
  if (!round.round) return [];
  const spots = other.round ? [other.at] : [other.at, ...SIGNS.flatMap((a) => SIGNS.flatMap((b) => SIGNS.map((c) => add(add(add(other.at, other.ways[0], a * other.half[0]), other.ways[1], b * other.half[1]), other.ways[2], c * other.half[2]))))];
  return spots.map((spot) => {
    const way = add(spot, round.at, -1);
    return add(way, round.ways[0], -dot(way, round.ways[0]));
  });
}

/** How deep two boxes stand in each other, in mm: the least way that takes them apart. Below 0 is how far apart they are at least. */
export function depth(a: Solid, b: Solid): number {
  const apart = add(b.at, a.at, -1);
  let least = Infinity;
  for (const axis of [...a.ways, ...b.ways, ...a.ways.flatMap((one) => b.ways.map((other) => cross(one, other))), ...outOf(a, b), ...outOf(b, a)]) {
    const long = Math.hypot(...axis);
    if (long < 1e-6) continue;
    least = Math.min(least, (reach(a, axis) + reach(b, axis) - Math.abs(dot(apart, axis))) / long);
    if (least < -50) return least;
  }
  return least;
}
/** The same for two bodies: where they stand in each other the most, or come nearest. */
export const deepest = (a: readonly Solid[], b: readonly Solid[]): number => Math.max(-Infinity, ...a.flatMap((one) => b.map((other) => depth(one, other))));

/** How low and how high a body reaches along z, and its box. */
export function rangeOf(solids: readonly Solid[]): { from: Vec; to: Vec } {
  const ends = solids.map((solid) => {
    const out: Vec = [reach(solid, [1, 0, 0]), reach(solid, [0, 1, 0]), reach(solid, [0, 0, 1])];
    return { from: add(solid.at, out, -1), to: add(solid.at, out) };
  });
  return { from: [0, 1, 2].map((k) => Math.min(...ends.map((end) => end.from[k]!))) as Vec, to: [0, 1, 2].map((k) => Math.max(...ends.map((end) => end.to[k]!))) as Vec };
}
