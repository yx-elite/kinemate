import type { SectionCut } from "@kinemate/schema";
import { type Matrix4, Vector3 } from "three";

/**
 * Where the camera stands and what it looks at, in metres, in the machine's own frame: the axes of
 * its drawing, before it is stood upright and turned to its front. So a saved view stays on the
 * machine when its placement changes.
 */
export type CameraPose = { position: [number, number, number]; target: [number, number, number] };

/** A camera pose, and where it cuts the machine, if it does. */
export type CutPose = CameraPose & { cut?: SectionCut };

/** A pose for a view, with the paths of the parts it frames from the side it looks from, if it is for some. */
export type ViewPose = CutPose & { parts?: readonly string[] };

/** The camera at `position`, looking at `target`, both in the scene, as a pose in `machine`'s frame: the matrix that places the machine in the scene. */
export function poseIn(machine: Matrix4, position: Vector3, target: Vector3): CameraPose {
  const back = machine.clone().invert();
  const own = (point: Vector3) => point.clone().applyMatrix4(back).toArray();
  return { position: own(position), target: own(target) };
}

/** Where the camera of `pose` stands and what it looks at, in the scene, for a machine placed by `machine`. */
export function placeOf(machine: Matrix4, { position, target }: CameraPose): { position: Vector3; target: Vector3 } {
  return { position: new Vector3(...position).applyMatrix4(machine), target: new Vector3(...target).applyMatrix4(machine) };
}

export const samePose = (a: CameraPose, b: CameraPose) => a.position.every((at, axis) => at === b.position[axis]) && a.target.every((at, axis) => at === b.target[axis]);
