import { add, direction, dot, type Matrix, point, type Vec } from "./matrix.ts";
import type { Block, Part } from "./resolve.ts";

// Where a straight line runs through the material of a part, as the plan gives it: its blocks less its pockets.

export type Span = [from: number, to: number];
const WHOLE: Span = [-1e5, 1e5];
/** Less than this is no thickness, in mm. */
const THIN = 1e-3;

const both = (a: Span, b: Span): Span => [Math.max(a[0], b[0]), Math.min(a[1], b[1])];
/** Where a line stays between two planes square to `way`. */
function slab(at: Vec, go: Vec, way: Vec, from: number, to: number): Span {
  const [here, speed] = [dot(at, way), dot(go, way)];
  if (Math.abs(speed) < 1e-9) return here > from + THIN && here < to - THIN ? WHOLE : [0, 0];
  const ends = [(from - here) / speed, (to - here) / speed].sort((a, b) => a - b);
  return [ends[0]!, ends[1]!];
}

/** Where a line runs in a round bar that never ends. */
function inBar(at: Vec, go: Vec, on: Vec, axis: Vec, r: number): Span {
  const flat = (v: Vec) => add(v, axis, -dot(v, axis));
  const [o, d] = [flat(add(at, on, -1)), flat(go)];
  const [a, b, c] = [dot(d, d), dot(o, d), dot(o, o) - r * r];
  if (a < 1e-9) return c < -THIN ? WHOLE : [0, 0];
  const root = b * b - a * c;
  return root <= 0 ? [0, 0] : [(-b - Math.sqrt(root)) / a, (-b + Math.sqrt(root)) / a];
}

const AXES: readonly Vec[] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
const inBox = (at: Vec, go: Vec, from: Vec, to: Vec) => AXES.reduce((span, way, k) => both(span, slab(at, go, way, from[k]!, to[k]!)), WHOLE);

/** What is left of `spans` without `gone`. */
const less = (spans: readonly Span[], gone: Span): Span[] => (gone[1] - gone[0] < THIN ? [...spans] : spans.flatMap(([from, to]) => ([[from, Math.min(to, gone[0])], [Math.max(from, gone[1]), to]] as Span[]).filter(([a, b]) => b - a > THIN)));

function inBlock(block: Block, at: Vec, go: Vec): Span[] {
  if (block.shape === "box") {
    const { tube, from, to } = block;
    const solid = inBox(at, go, from, to);
    if (!tube) return [solid];
    const hollow = (end: Vec, by: number) => end.map((x, k) => x + (Math.abs(tube.axis[k]!) > 0.5 ? 0 : by)) as Vec;
    return less([solid], inBox(at, go, hollow(from, tube.t), hollow(to, -tube.t)));
  }
  const start = dot(block.at, block.axis);
  const ends = slab(at, go, block.axis, start, start + block.length);
  const solid = both(ends, inBar(at, go, block.at, block.axis, block.d / 2));
  return block.bore ? less([solid], both(ends, inBar(at, go, block.at, block.axis, block.bore / 2))) : [solid];
}

/** Where the line from `at` along `go` runs in the part's material, in the part's own frame, from the first to the last. */
export function materialOn(part: Pick<Part, "blocks" | "features">, at: Vec, go: Vec): Span[] {
  const solid = part.blocks.flatMap((block) => inBlock(block, at, go)).filter(([from, to]) => to - from > THIN);
  const joined: Span[] = [];
  for (const [from, to] of solid.sort((a, b) => a[0] - b[0])) {
    const last = joined.at(-1);
    if (last && from <= last[1] + THIN) last[1] = Math.max(last[1], to);
    else joined.push([from, to]);
  }
  return part.features.reduce((left, feature) => (feature.kind === "pocket" ? less(left, inBox(at, go, feature.from, feature.to)) : left), joined);
}

/** The same for a copy of it, with the line in the machine. `into` leads from the machine to the part's frame. */
export const materialIn = (part: Pick<Part, "blocks" | "features">, into: Matrix, at: Vec, go: Vec): Span[] => materialOn(part, point(into, at), direction(into, go));
