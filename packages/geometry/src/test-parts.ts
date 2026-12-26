import { boxesOf, inside, type MotionFile, movedPoint, type Part, placesOf, type Shape } from "@kinemate/schema";
import type { PartList, Point } from "./part-tree.ts";

// Small part lists made by hand, and where a motion has their parts, for the tests of what compares two
// revisions.

/** A block with these sides, measured from its middle. `lean` moves its centre of volume off that middle, as a hole near one corner does. */
export const block = (sides: Point, { lean = [0, 0, 0], ...more }: Partial<Shape> & { lean?: Point } = {}): Shape & { lean: Point } => {
  const [x, y, z] = sides;
  const spread = ([a, b]: number[]) => (x * y * z * (a! ** 2 + b! ** 2)) / 12;
  const moments = [[y, z], [x, z], [x, y]].map(spread).sort((a, b) => a - b) as Point;
  const half = sides.map((side) => side / 2) as Point;
  const box: Shape["box"] = [half.map((side) => -side) as Point, half];
  return { name: "Block", volume: x * y * z, area: 2 * (x * y + y * z + z * x), moments, box, triangles: 12, colour: null, fastener: null, lean, ...more };
};
/** A round bar along its own X. */
export const bar = (long: number, radius: number, more: Partial<Shape> = {}) => {
  const volume = Math.PI * radius ** 2 * long;
  const across = (volume * (3 * radius ** 2 + long ** 2)) / 12;
  return block([long, 2 * radius, 2 * radius], { volume, area: 2 * Math.PI * radius * (radius + long), moments: [(volume * radius ** 2) / 2, across, across], ...more });
};

/** A part at `at`, turned by so many degrees about the machine's Z. */
export type Placed = { path: string; shape: Shape & { lean: Point }; at: Point; turn?: number };

export function listOf(placed: Placed[]): PartList {
  const shapes = [...new Set(placed.map(({ shape }) => shape))];
  const parts = placed.map(({ path, shape, at, turn = 0 }): Part => {
    const [cos, sin] = [Math.cos((turn * Math.PI) / 180), Math.sin((turn * Math.PI) / 180)];
    const place = ([x, y, z]: Point): Point => [cos * x - sin * y + at[0], sin * x + cos * y + at[1], z + at[2]];
    const corners = [0, 1].flatMap((x) => [0, 1].flatMap((y) => [0, 1].map((z) => place([shape.box[x]![0], shape.box[y]![1], shape.box[z]![2]]))));
    const side = (pick: (...values: number[]) => number) => [0, 1, 2].map((axis) => pick(...corners.map((corner) => corner[axis]!))) as Point;
    const transform = [cos, sin, 0, 0, -sin, cos, 0, 0, 0, 0, 1, 0, ...at, 1];
    return { path, shape: `s${shapes.indexOf(shape)}`, transform, box: [side(Math.min), side(Math.max)], center: place(shape.lean) };
  });
  return { recipe: 1, shapes: Object.fromEntries(shapes.map(({ lean: _, ...shape }, at) => [`s${at}`, shape])), parts };
}

/**
 * Where the middle of the part at `path` is as `motion` plays, at `t` seconds, by the sum the 3D view uses. As
 * there, belts come first, and of two things that list a part the last one moves it.
 */
export function playing(motion: MotionFile, { parts }: PartList): (path: string, t: number) => Point {
  const places = placesOf(motion, boxesOf(motion.groups, parts));
  const centers = new Map(parts.map((part) => [part.path, part.center]));
  const things = [...motion.belts, ...motion.groups];
  return (path, t) => {
    const poses = places.at(t);
    const mover = things.findLast((thing) => poses.has(thing.id) && thing.parts.some((part) => inside(path, part)));
    return (mover ? movedPoint(poses.get(mover.id)!.move, centers.get(path)!) : centers.get(path)!) as Point;
  };
}
