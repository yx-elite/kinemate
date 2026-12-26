import { type Camera, Quaternion, Vector3 } from "three";

/**
 * A side to look at the model from, in the workspace's frame: X to the right, Y away from you,
 * Z up. Each part is -1, 0 or 1, so a view cube's faces, edges and corners are all one of these.
 * Front is the side the camera starts on, at -Y.
 */
export type ViewSide = readonly [x: -1 | 0 | 1, y: -1 | 0 | 1, z: -1 | 0 | 1];

/** The six straight views, as in a CAD program. */
export const VIEWS = {
  front: [0, -1, 0],
  back: [0, 1, 0],
  left: [-1, 0, 0],
  right: [1, 0, 0],
  top: [0, 0, 1],
  bottom: [0, 0, -1],
} as const satisfies Record<string, ViewSide>;

/**
 * How far a view from straight above or below leans toward the front. A camera looking exactly
 * along the up axis has no left or right, so it would face any way. This much is too little to see.
 */
const LEAN = 1e-3;

/** The direction from the model's centre to the camera for `side`. From above or below, the front shows at the bottom of the picture. */
export function directionOf([x, y, z]: ViewSide): Vector3 {
  return leaning(new Vector3(x, y, z));
}

/** `direction`, of length 1, leaning toward the front when it looks straight down or up, so it has a left and a right. */
export function leaning(direction: Vector3): Vector3 {
  const level = Math.hypot(direction.x, direction.y);
  if (level < 1e-9 * direction.length()) direction.set(0, -LEAN * Math.abs(direction.z), direction.z);
  return direction.normalize();
}

/** Eases a glide in and out, for `t` from 0 to 1. */
export function easeInOut(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
}

const UP = new Vector3(0, 0, 1);

/**
 * The camera's direction from its target a share `t` of the way from `from` to `to`, both of
 * length 1: it turns around the target at an even pace, never through it.
 */
export function turnToward(from: Vector3, to: Vector3, t: number): Vector3 {
  const whole = new Quaternion().setFromUnitVectors(from, to);
  // Two sides across the machine from each other have no one shortest turn, and three.js picks any
  // axis, such as one that swings under the floor. Turn about the axis nearest to up instead, so
  // the camera goes round the machine.
  if (from.dot(to) < -1 + 1e-9 && Math.abs(from.z) < 1) whole.setFromAxisAngle(UP.clone().addScaledVector(from, -from.z).normalize(), Math.PI);
  return from.clone().applyQuaternion(new Quaternion().slerp(whole, t));
}

/** Which way `camera` looks, as a view cube takes it: its three axes one after another. Null while they are still `told`, the ones the cube has. */
export function newAxes(camera: Camera, told: readonly number[]): number[] | null {
  const at = camera.matrixWorld.elements;
  const axes = [at[0], at[1], at[2], at[4], at[5], at[6], at[8], at[9], at[10]];
  return told.length === 0 || axes.some((value, index) => Math.abs(value - told[index]!) > 1e-6) ? axes : null;
}
