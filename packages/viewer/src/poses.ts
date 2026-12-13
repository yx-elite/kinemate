import { type DrawnBox, type MotionFile, type Places, placesOf } from "@kinemate/schema";
import { Matrix4 } from "three";

/**
 * Where each moving group stands at a time of the cycle, as a move from where the drawing shows
 * it, in the drawing's own frame (metres, as the model file is). The sum itself is `placesOf` in
 * `@kinemate/schema`, which the timeline and Kinora read too: slides and turns go from step to
 * step with their motion profile, on top of the group they are mounted on, and a carried thing,
 * such as a pallet, moves with whatever holds it then. Here it only turns into matrices.
 */
export type Cycle = { motion: MotionFile; places: Places; boxes: ReadonlyMap<string, DrawnBox> };

/** The cycle of a motion file, worked out once. `boxes` are its groups' boxes as drawn, in mm, by group id. */
export const cycleOf = (motion: MotionFile, boxes: ReadonlyMap<string, DrawnBox> = new Map()): Cycle => ({ motion, places: placesOf(motion, boxes), boxes });

/** A group's move, as a matrix in the drawing's frame, and how much of it shows: 1 in full, 0 not at all. */
export type Pose = { matrix: Matrix4; shown: number };

/**
 * Each group's pose at `t` seconds into the cycle, by group id. A group that stands where the
 * drawing shows it at `t`, in full, is left out. A carried thing on its way out of the machine, or
 * back in, keeps its size and place, and shows less and less, or more and more: eased, so it
 * leaves and comes in gently.
 */
export function posesAt({ places }: Cycle, t: number): Map<string, Pose> {
  const poses = new Map<string, Pose>();
  for (const [id, { move: m, shown }] of places.at(t)) {
    const matrix = new Matrix4().set(m[0], m[1], m[2], m[3] / 1000, m[4], m[5], m[6], m[7] / 1000, m[8], m[9], m[10], m[11] / 1000, 0, 0, 0, 1);
    poses.set(id, { matrix, shown: shown * shown * (3 - 2 * shown) });
  }
  return poses;
}
