import { type Placement, type PlacementChange, type Side, SIDES } from "@kinemate/schema";

/** A direction in the scene, three numbers. */
export type Direction = readonly [x: number, y: number, z: number];

/** A face someone clicked: its height in the scene, in metres, and its outward normal there, of length 1. */
export type Face = { height: number; normal: Direction };

/** What a click on a face picks: the floor the machine stands on, or its front. */
export type FaceKind = "floor" | "front";

/** Millimetres in a metre: placement.json keeps millimetres, the scene metres. */
export const MM = 1000;

/** A face that leans less than this from level counts as flat: 5 degrees, as the cosine of its normal's lean from straight up. */
const FLAT = Math.cos((5 * Math.PI) / 180);

/**
 * The turn around the workspace's up axis, in radians, that brings the machine's `front` to the
 * workspace's front, -Y, once its drawing stands with `up` up. Each side in `SIDES` is a quarter
 * turn on from the one before it.
 */
export function turnOf({ up, front }: Pick<Placement, "up" | "front">): number {
  return (-SIDES[up].indexOf(front) * Math.PI) / 2;
}

/** A direction in the drawing, such as how far a part went in mm, as the scene has it: X to the right, Y to the back and Z up. */
export function inScene([x, y, z]: Direction, placed: Pick<Placement, "up" | "front">): Direction {
  const [across, deep, high] = placed.up === "y" ? [x, -z, y] : [x, y, z];
  const turn = turnOf(placed);
  return [across * Math.cos(turn) - deep * Math.sin(turn), across * Math.sin(turn) + deep * Math.cos(turn), high];
}

/**
 * The side of the drawing that faces `direction`, a direction in the scene, for a machine standing
 * as `placed` says: the side nearest to it along the floor. Null when `direction` points more up
 * or down than sideways, so no side faces it.
 */
export function sideToward([x, y, z]: Direction, placed: Pick<Placement, "up" | "front">): Side | null {
  if (Math.abs(z) >= Math.hypot(x, y)) return null;
  // The direction's angle seen from above, before the machine was turned: the sides' own angles
  // start at -90 degrees, the workspace's front.
  const quarter = Math.round((Math.atan2(y, x) - turnOf(placed) + Math.PI / 2) / (Math.PI / 2));
  return SIDES[placed.up][((quarter % 4) + 4) % 4];
}

/**
 * The change a click on `face` makes, or null when that face can't be picked for `kind`. A floor
 * face must be flat: it faces straight up or down, within 5 degrees. Its height is rounded to a
 * hundredth of a millimetre: the digits after that are only noise. A front face must stand more
 * upright than flat, and its side is the one its normal points to.
 */
export function pickedBy(kind: FaceKind, { height, normal }: Face, placed: Pick<Placement, "up" | "front">): PlacementChange | null {
  if (kind === "floor") return Math.abs(normal[2]) >= FLAT ? { floor: Math.round(height * MM * 100) / 100 } : null;
  const front = sideToward(normal, placed);
  return front && { front };
}
