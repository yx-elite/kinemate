import { type DrawnBox, type MotionFile, type Places, placesOf } from "@kinemate/schema";
import { Matrix4, Vector3 } from "three";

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

/** The least size a carried thing shrinks to as it goes away: never nothing, which no matrix can be turned back from. */
const GONE = 1e-4;

/**
 * Each group's move at `t` seconds into the cycle, as a matrix in the drawing's frame, by group id.
 * A group that stands where the drawing shows it at `t` is left out. A carried thing on its way out
 * of the machine, or back in, shrinks toward its own middle, or grows from it.
 */
export function posesAt({ places, boxes }: Cycle, t: number): Map<string, Matrix4> {
  const poses = new Map<string, Matrix4>();
  for (const [id, { move: m, shown }] of places.at(t)) {
    const pose = new Matrix4().set(m[0], m[1], m[2], m[3] / 1000, m[4], m[5], m[6], m[7] / 1000, m[8], m[9], m[10], m[11] / 1000, 0, 0, 0, 1);
    const box = boxes.get(id);
    if (shown < 1) {
      // Eased, so it leaves and comes in gently.
      const size = Math.max(GONE, shown * shown * (3 - 2 * shown));
      const middle = box ? new Vector3((box[0][0] + box[1][0]) / 2000, (box[0][1] + box[1][1]) / 2000, (box[0][2] + box[1][2]) / 2000).applyMatrix4(pose) : new Vector3().setFromMatrixPosition(pose);
      pose.premultiply(new Matrix4().makeTranslation(middle).scale(new Vector3(size, size, size)).multiply(new Matrix4().makeTranslation(middle.clone().negate())));
    }
    poses.set(id, pose);
  }
  return poses;
}
