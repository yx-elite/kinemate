import type { TourMove } from "@kinemate/schema";
import { Vector3 } from "three";
import type { CameraPose } from "./camera-pose";
import { easeInOut, turnToward } from "./views";

/**
 * How much farther back a shot stands than a plain fit of its parts: the room its camera moves in,
 * and around its words and the bars, so a part is never cut off at the picture's edge.
 */
export const SHOT_ROOM = 1.08;

/** How far an orbit circles round what it shows, in degrees, from one end of the shot to the other. */
const ORBIT_DEGREES = 60;
/** How far a crane rises, in degrees of the camera's height over what it shows. */
const CRANE_DEGREES = 22;
/** How far a slide travels sideways, as a share of the camera's distance. */
const SLIDE_SHARE = 0.5;
/** The camera never looks straight down or up during a crane: a picture from the pole spins. */
const STEEPEST = Math.cos((8 * Math.PI) / 180);

/**
 * A slow, even pace with soft ends, as a film camera on a dolly moves: half a sine wave. Steadier
 * than the glide's ease, so the move reads as one calm motion rather than a jump.
 */
const dolly = (u: number) => 0.5 - Math.cos(Math.PI * Math.min(1, Math.max(0, u))) / 2;

const vector = (point: readonly number[]) => new Vector3(point[0], point[1], point[2]);
const toPose = (position: Vector3, target: Vector3): CameraPose => ({ position: position.toArray(), target: target.toArray() });

/** A direction across `n` that lies flat, square to `up`: the camera's right. Any square one when `n` points along `up`. */
function across(n: Vector3, up: Vector3): Vector3 {
  const right = up.clone().cross(n);
  if (right.lengthSq() > 1e-9) return right.normalize();
  return new Vector3(1, 0, 0).cross(n).lengthSq() > 1e-9 ? new Vector3(1, 0, 0).cross(n).normalize() : new Vector3(0, 1, 0).cross(n).normalize();
}

/**
 * Where a shot's camera stands a share `u` (0 to 1) through the shot, as its `move` says, from
 * `base`: the pose that frames what the shot shows, as a view of its parts does. `up` is the
 * machine's up, in the same frame as the poses. Each move keeps what it shows in the picture the
 * whole time and stays near `base`, so going from one shot to the next is never a long way.
 */
export function shotPose(base: CameraPose, move: TourMove, u: number, up: readonly number[]): CameraPose {
  const target = vector(base.target);
  const away = vector(base.position).sub(target);
  const distance = away.length() * SHOT_ROOM;
  const n = away.normalize();
  const sky = vector(up).normalize();
  const e = dolly(u);
  switch (move) {
    case "push":
      return toPose(target.clone().addScaledVector(n, distance * (1.2 - 0.4 * e)), target);
    case "pull":
      return toPose(target.clone().addScaledVector(n, distance * (0.8 + 0.45 * e)), target);
    case "orbit": {
      const turned = n.clone().applyAxisAngle(sky, ((e - 0.5) * ORBIT_DEGREES * Math.PI) / 180);
      return toPose(target.clone().addScaledVector(turned, distance), target);
    }
    case "crane": {
      // A negative turn about the camera's right lifts the camera toward up.
      let risen = n.clone().applyAxisAngle(across(n, sky), (-(e - 0.5) * CRANE_DEGREES * Math.PI) / 180);
      if (Math.abs(risen.dot(sky)) > STEEPEST) risen = n;
      return toPose(target.clone().addScaledVector(risen, distance * (1.04 - 0.08 * e)), target);
    }
    case "slide": {
      const moved = target.clone().addScaledVector(across(n, sky), (e - 0.5) * SLIDE_SHARE * distance);
      return toPose(moved.clone().addScaledVector(n, distance), moved);
    }
  }
}

/**
 * Where the camera stands a share `t` (0 to 1) of the way from `from` to `to`, going from one shot to
 * the next: what it looks at moves straight across, and the camera swings round it at the same time,
 * coming closer or going farther, with soft ends, as the stage's own glide to a view does.
 */
export function glidePose(from: CameraPose, to: CameraPose, t: number): CameraPose {
  const e = easeInOut(Math.min(1, Math.max(0, t)));
  const [fromTarget, toTarget] = [vector(from.target), vector(to.target)];
  const [start, end] = [vector(from.position).sub(fromTarget), vector(to.position).sub(toTarget)];
  const distance = start.length() + (end.length() - start.length()) * e;
  const target = fromTarget.clone().lerp(toTarget, e);
  return toPose(target.clone().addScaledVector(turnToward(start.normalize(), end.normalize(), e), distance), target);
}

/**
 * Where a camera that goes straight from `start` to `end` stands a share `u` (0 to 1) of the way, with
 * the dolly's soft ends: both where it stands and what it looks at move along their lines together.
 */
export function dollyPose(start: CameraPose, end: CameraPose, u: number): CameraPose {
  const e = dolly(u);
  return toPose(vector(start.position).lerp(vector(end.position), e), vector(start.target).lerp(vector(end.target), e));
}
