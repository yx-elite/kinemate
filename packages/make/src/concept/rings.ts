import { add, cross, dot, unit, type Vec } from "../matrix.ts";
import type { Round } from "./mechanism.ts";

/** From this many corners on a regular figure is a circle written as corners, as ideas had them before they knew `rounds`. */
const CORNERS = 8;
/** How far a corner may be off, as a share of the radius. */
const OFF = 0.01;

const apart = (a: Vec, b: Vec) => Math.hypot(...add(a, b, -1));
const SAME = 1e-3;

/** The circle whose corners these are, or null: a loop that closes, flat, with every corner as far from the middle and from the next one. */
function circleOf(loop: readonly Vec[]): Round | null {
  const corners = loop.slice(1);
  const n = corners.length;
  if (n < CORNERS || apart(loop[0]!, loop.at(-1)!) > SAME) return null;
  const at = corners.reduce<Vec>((sum, one) => add(sum, one, 1 / n), [0, 0, 0]);
  const r = apart(corners[0]!, at);
  if (r < SAME) return null;
  const near = (is: number, should: number) => Math.abs(is - should) <= OFF * r;
  const square = cross(add(corners[0]!, at, -1), add(corners[1]!, at, -1));
  if (Math.hypot(...square) < SAME) return null;
  const axis = unit(square);
  const side = 2 * r * Math.sin(Math.PI / n);
  return corners.every((one, k) => near(apart(one, at), r) && near(dot(add(one, at, -1), axis), 0) && near(apart(one, corners[(k + 1) % n]!), side)) ? { at, axis, r, long: 0 } : null;
}

/** Takes the circles out of a body's lines. One may be written as several lines that go on from each other. */
export function ringsIn(lines: readonly Vec[][]): { lines: Vec[][]; rounds: Round[] } {
  const left = [...lines];
  const rounds: Round[] = [];
  for (const line of lines) {
    if (!left.includes(line)) continue;
    const used = [line];
    let loop = line;
    while (apart(loop[0]!, loop.at(-1)!) > SAME) {
      // A line of two points is a spoke, not a piece of the circle.
      const next = left.find((other) => other.length > 2 && !used.includes(other) && Math.min(apart(other[0]!, loop.at(-1)!), apart(other.at(-1)!, loop.at(-1)!)) < SAME);
      if (!next) break;
      used.push(next);
      loop = [...loop, ...(apart(next[0]!, loop.at(-1)!) < SAME ? next : [...next].reverse()).slice(1)];
    }
    const round = circleOf(loop);
    if (!round) continue;
    rounds.push(round);
    for (const one of used) left.splice(left.indexOf(one), 1);
  }
  return { lines: left, rounds };
}
