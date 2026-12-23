import type { CameraPose } from "@kinemate/viewer";
import type { Placement } from "@kinemate/schema";

type Point = CameraPose["position"];

/** The camera of `pose`, walked `degrees` round the machine at the same height and distance. `up` is the axis of its drawing that stands upright. */
export function around({ position, target }: CameraPose, up: Placement["up"], degrees: number): CameraPose {
  const angle = (degrees * Math.PI) / 180;
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  const [x, y, z] = position.map((value, axis) => value - target[axis]) as Point;
  const turned: Point = up === "z" ? [x * cos - y * sin, x * sin + y * cos, z] : [x * cos + z * sin, y, z * cos - x * sin];
  return { target, position: turned.map((value, axis) => value + target[axis]) as Point };
}
