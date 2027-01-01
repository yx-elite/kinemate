import { Vector3 } from "three";

/** How much of the scene a camera sees up and down, in degrees, and the tangent of half of it. */
export const FIELD_OF_VIEW = 35;
export const HALF_VIEW_TAN = Math.tan(((FIELD_OF_VIEW / 2) * Math.PI) / 180);
/** Just above the floor: how far down you can turn the camera. */
export const LOWEST = Math.PI * 0.495;

/** A corner seen from the camera's side: how far across the view, and how far toward the camera. */
type Corner = readonly [across: number, toward: number];

/**
 * A model's corners as a camera sees them from one side: `wide` holds them across the view, along
 * `right`, and `high` holds them up the view, along `up`.
 */
export type Seen = { right: Vector3; up: Vector3; wide: Corner[]; high: Corner[] };

/**
 * What a camera that looks from `back` sees of `corners`, measured from `centre`. Only the corners
 * on the outline are kept, so framing a machine of 16,000 parts again costs as little as framing
 * one of ten.
 */
export function seenFrom(corners: Vector3[], centre: Vector3, back: Vector3): Seen {
  const right = new Vector3(0, 0, 1).cross(back).normalize();
  const up = back.clone().cross(right);
  const offset = new Vector3();
  const along = (axis: Vector3) => outline(corners.map((corner): Corner => [offset.subVectors(corner, centre).dot(axis), offset.dot(back)]));
  return { right, up, wide: along(right), high: along(up) };
}

/**
 * The corners on the outline of `points`. A corner inside it is never the farthest out, whatever
 * the camera's distance, so it never decides the framing.
 */
function outline(points: Corner[]): Corner[] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const turnsLeft = (from: Corner, by: Corner, to: Corner) => (by[0] - from[0]) * (to[1] - from[1]) > (by[1] - from[1]) * (to[0] - from[0]);
  // One side of the outline, from the first point to the one before the last.
  const side = (ordered: Corner[]) => {
    const kept: Corner[] = [];
    for (const point of ordered) {
      while (kept.length >= 2 && !turnsLeft(kept.at(-2)!, kept.at(-1)!, point)) kept.pop();
      kept.push(point);
    }
    return kept.slice(0, -1);
  };
  return sorted.length < 3 ? sorted : [...side(sorted), ...side(sorted.reverse())];
}

/**
 * How far to move the camera across so the corners' picture is centred: the farthest corner on
 * one side of the view looks as far out as the farthest corner on the other. Found by halving,
 * because each corner's place on screen moves steadily as the camera moves.
 */
function middle(points: Corner[], distance: number): number {
  const lopsided = (shift: number) => {
    let [most, least] = [-Infinity, Infinity];
    for (const [across, toward] of points) {
      const seen = (across - shift) / (distance - toward);
      [most, least] = [Math.max(most, seen), Math.min(least, seen)];
    }
    return most + least;
  };
  let [low, high] = [Infinity, -Infinity];
  for (const [across] of points) [low, high] = [Math.min(low, across), Math.max(high, across)];
  for (let step = 0; step < 40; step++) {
    const shift = (low + high) / 2;
    if (lopsided(shift) > 0) low = shift;
    else high = shift;
  }
  return (low + high) / 2;
}

/**
 * Where the camera stands to frame what it sees in a view that reaches `tanAcross` to each side
 * and `tanUp` up and down, as tangents of the half angles: how far back, and how far the point it
 * looks at moves sideways and up from the centre. Seen in perspective, the model's near end looks
 * bigger than its far end, so looking at its centre would leave the picture lopsided. Moving the
 * camera across, not turning it, centres the picture and keeps the angle.
 */
export function fit({ right, up, wide, high }: Seen, tanAcross: number, tanUp: number): { distance: number; shift: Vector3 } {
  const sides = [
    { points: wide, tan: tanAcross },
    { points: high, tan: tanUp },
  ];
  // Corners a and b both show at distance d, with the camera moved across freely, when
  // (a - b) / tan <= 2d - toward(a) - toward(b), from the edges of the view cone. The worst a
  // and the worst b can be found apart.
  let distance = 0;
  for (const { points, tan } of sides) {
    let [oneWay, otherWay] = [-Infinity, -Infinity];
    for (const [across, toward] of points) [oneWay, otherWay] = [Math.max(oneWay, across / tan + toward), Math.max(otherWay, toward - across / tan)];
    distance = Math.max(distance, (oneWay + otherWay) / 2);
  }
  const [sideways, upward] = sides.map(({ points }) => middle(points, distance));
  return { distance, shift: right.clone().multiplyScalar(sideways).addScaledVector(up, upward) };
}
