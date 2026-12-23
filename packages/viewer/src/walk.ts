import { CatmullRomCurve3, Vector3 } from "three";
import type { CameraPose } from "./camera-pose.ts";

/** How many pieces the way between two points is measured in: enough for an even pace. */
const PIECES = 32;
/** What share of the walk it takes to get going, and to stop. */
const SOFT = 0.12;
/** A walker who looks straight ahead looks where their way goes over the next metres, this many: they turn before the bend, not in it. */
const AHEAD = 1.2;
/** How far apart the places are at which it is found which way that is, in metres. */
const STEP = 0.1;
/** How far off what they look at then lies, in metres. */
const FAR = 4;
/** Nearer than this, in metres, there is no side left to look at a thing from. */
const TOO_NEAR = 0.05;

type Point = readonly number[];
const vector = (point: Point) => new Vector3(point[0], point[1], point[2]);

/** The way a walk goes, on the floor: how long it is in metres, what share of it lies before each point, and where it is at a share, from 0 to 1. */
export type WalkWay = { length: number; shares: readonly number[]; at: (share: number) => Vector3 };

/** One smooth way through `points`, two at least, in metres. It goes through each, and never swings wide between two that stand close. */
export function walkWay(points: readonly Point[]): WalkWay {
  const curve = new CatmullRomCurve3(points.map(vector), false, "centripetal");
  curve.arcLengthDivisions = PIECES * (points.length - 1);
  const lengths = curve.getLengths();
  const length = lengths.at(-1)!;
  if (!(length > 1e-6)) return { length: 0, shares: points.map((_, n) => n / (points.length - 1)), at: () => vector(points[0]!) };
  return { length, shares: points.map((_, n) => lengths[n * PIECES]! / length), at: (share) => curve.getPointAt(Math.min(1, Math.max(0, share))) };
}

/** What share of the way a walker has done a share `u` of the time: an even pace, but for the first steps and the last. */
export function walked(u: number): number {
  const at = Math.min(1, Math.max(0, u));
  if (at > 0.5) return 1 - walked(1 - at);
  return (at < SOFT ? at ** 2 / (2 * SOFT) : at - SOFT / 2) / (1 - SOFT);
}

/** A look from the eye: which way round, how far up, and how far off, in radians and metres. */
type Look = { round: number; up: number; away: number };

/** `angle`, in radians, the short way round: half a turn at most, to either side. */
const shortWay = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));

/**
 * Which way round a walker along `way` looks when they look straight ahead, at a share of the way: where the
 * way goes on average over the next metres, so they turn at an even pace, also where the way turns back on
 * itself. `roundOf` says which way round a step goes, or null for none.
 */
function lookAhead(way: WalkWay, roundOf: (step: Vector3) => number | null): (share: number) => number {
  const count = Math.max(1, Math.ceil(way.length / STEP));
  /** What the ways round add up to before each place, to take an average between any two. */
  const sums = [0];
  let [round, here] = [0, way.at(0)];
  let known = false;
  for (let n = 1; n <= count; n++) {
    const next = way.at(n / count);
    const goes = roundOf(next.clone().sub(here));
    if (goes !== null) {
      round = known ? round + shortWay(goes - round) : goes;
      // The first steps that go nowhere look where the first real one goes.
      if (!known) sums.forEach((_, at) => (sums[at] = round * at));
      known = true;
    }
    sums.push(sums.at(-1)! + round);
    here = next;
  }
  // Past its end the way goes on straight.
  const before = (at: number) => {
    if (at >= count) return sums[count]! + (at - count) * round;
    const whole = Math.floor(at);
    return sums[whole]! + (at - whole) * (sums[whole + 1]! - sums[whole]!);
  };
  const over = way.length > 0 ? (AHEAD / way.length) * count : 1;
  return (share) => (before(share * count + over) - before(share * count)) / over;
}

/**
 * A camera that walks along `way`, `eye` metres over it: where it stands a share `u` (0 to 1) through the
 * walk. At each point it looks at what `lookedAt` gives for its number, in metres, or straight ahead for
 * null, and between two it turns from the one to the other, as a head turns. `sky` is up: Y or Z.
 */
export function walkCamera(way: WalkWay, eye: number, sky: Point): (u: number, lookedAt: (n: number) => Point | null) => CameraPose {
  const [up, north] = [vector(sky), new Vector3(1, 0, 0)];
  const west = up.clone().cross(north);
  const roundOf = (toward: Vector3) => Math.atan2(toward.dot(west), toward.dot(north));
  const ahead = lookAhead(way, (step) => (Math.hypot(step.dot(west), step.dot(north)) > 1e-6 ? roundOf(step) : null));

  return (u, lookedAt) => {
    const share = walked(u);
    const position = way.at(share).addScaledVector(up, eye);
    const lookOf = (n: number): Look => {
      const at = lookedAt(n);
      const toward = at && vector(at).sub(position);
      if (!toward || toward.length() <= TOO_NEAR) return { round: ahead(share), up: 0, away: FAR };
      return { round: roundOf(toward), up: Math.asin(Math.min(1, Math.max(-1, toward.dot(up) / toward.length()))), away: toward.length() };
    };
    /** The point it comes to next, or the last one. */
    const next = way.shares.findIndex((at, n) => n > 0 && (at > share || n === way.shares.length - 1));
    const [from, to] = [way.shares[next - 1]!, way.shares[next]!];
    const t = to > from ? Math.min(1, Math.max(0, (share - from) / (to - from))) : 0;
    const e = t * t * (3 - 2 * t);
    const [a, b] = [lookOf(next - 1), lookOf(next)];
    const [round, high, away] = [a.round + shortWay(b.round - a.round) * e, a.up + (b.up - a.up) * e, a.away + (b.away - a.away) * e];
    const looksTo = north.clone().multiplyScalar(Math.cos(round)).addScaledVector(west, Math.sin(round)).multiplyScalar(Math.cos(high)).addScaledVector(up, Math.sin(high));
    return { position: position.toArray(), target: position.clone().addScaledVector(looksTo, away).toArray() };
  };
}
