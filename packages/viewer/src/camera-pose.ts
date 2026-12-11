import { type Matrix4, Vector3 } from "three";

/**
 * Where the camera stands and what it looks at, in metres, in the machine's own frame: the axes of
 * its drawing, before it is stood upright and turned to its front. So a saved view stays on the
 * machine when its placement changes.
 */
export type CameraPose = { position: [number, number, number]; target: [number, number, number] };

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
