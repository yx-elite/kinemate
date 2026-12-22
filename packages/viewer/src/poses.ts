import { type DrawnBox, type PlayedMotion, type Places, placesOf } from "@kinemate/schema";
import { Matrix4 } from "three";

/** A cycle the 3D view plays: a module's whole motion.json, or a shared file's, which names no proposal. */
export type ShownMotion = PlayedMotion & { fromProposal?: string };

/**
 * Where each moving group stands at a time of the cycle, as a move from where the drawing shows
 * it, in the drawing's own frame (metres, as the model file is). The sum itself is `placesOf` in
 * `@kinemate/schema`, which the timeline and Kinora read too: slides and turns go from step to
 * step with their motion profile, on top of the group they are mounted on, and a carried thing,
 * such as a pallet, moves with whatever holds it then. A belt mounted on a slide or turn, such as a
 * conveyor section on a lift, moves with it. Here it only turns into matrices.
 */
export type Cycle = { motion: ShownMotion; places: Places; boxes: ReadonlyMap<string, DrawnBox> };

/** The cycle of a motion file, worked out once. `boxes` are its groups' boxes as drawn, in mm, by group id. */
export const cycleOf = (motion: ShownMotion, boxes: ReadonlyMap<string, DrawnBox> = new Map()): Cycle => ({ motion, places: placesOf(motion, boxes), boxes });

/** A group's move, as a matrix in the drawing's frame, and how much of it shows: 1 in full, 0 not at all. */
export type Pose = { matrix: Matrix4; shown: number };

/** The parts each pose moves, by id: each group's, and each belt's, which only moves when it is mounted. */
export const movingParts = (motion: Pick<PlayedMotion, "belts" | "groups">): Map<string, readonly string[]> => new Map([...motion.belts, ...motion.groups].map((found) => [found.id, found.parts]));

/**
 * Each group's pose at `t` seconds into the cycle, by group id, and each mounted belt's by belt id.
 * Whatever stands where the drawing shows it at `t`, in full, is left out. A carried thing on its
 * way out of the machine, or back in, keeps its size and place, and shows less and less, or more
 * and more: eased, so it leaves and comes in gently. Belts come first: a part that is also in a
 * group of its own, such as a belt's drive pulley, is moved last by its group, so it moves as that.
 */
export function posesAt({ motion, places }: Cycle, t: number): Map<string, Pose> {
  const found = places.at(t);
  const belts = motion.belts.flatMap((belt) => (found.has(belt.id) ? [belt.id] : []));
  const poses = new Map<string, Pose>();
  for (const id of [...belts, ...[...found.keys()].filter((id) => !belts.includes(id))]) {
    const { move: m, shown } = found.get(id)!;
    const matrix = new Matrix4().set(m[0], m[1], m[2], m[3] / 1000, m[4], m[5], m[6], m[7] / 1000, m[8], m[9], m[10], m[11] / 1000, 0, 0, 0, 1);
    poses.set(id, { matrix, shown: shown * shown * (3 - 2 * shown) });
  }
  return poses;
}
