import { cross, unit, type Vec } from "./matrix.ts";

// What the drawing of the plan and the sketch of an idea share: how a view looks at the machine, and the outline of a body in it.

export type Flat = readonly [number, number];

/** Each view's right, its up, and the way to the eye. */
export const EYES: Record<"front" | "side" | "top", { right: Vec; up: Vec; eye: Vec }> = {
  front: { right: [1, 0, 0], up: [0, 0, 1], eye: [0, -1, 0] },
  side: { right: [0, -1, 0], up: [0, 0, 1], eye: [-1, 0, 0] },
  top: { right: [1, 0, 0], up: [0, 1, 0], eye: [0, 0, 1] },
};

/** The outline round some points. */
export function hullOf(points: readonly Flat[]): Flat[] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const turn = (o: Flat, a: Flat, b: Flat) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list: readonly Flat[]) => {
    const out: Flat[] = [];
    for (const one of list) {
      while (out.length > 1 && turn(out.at(-2)!, out.at(-1)!, one) <= 1e-6) out.pop();
      out.push(one);
    }
    return out.slice(0, -1);
  };
  return [...half(sorted), ...half(sorted.reverse())];
}

const ROUND = 144;
/** The corners a round end is drawn with: so many that nobody sees one. */
export function ringOf(at: Vec, axis: Vec, r: number, corners = ROUND): Vec[] {
  const u = unit(cross(axis, Math.abs(axis[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));
  const v = cross(axis, u);
  return Array.from({ length: corners }, (_, k) => {
    const [c, s] = [Math.cos((k / corners) * 2 * Math.PI) * r, Math.sin((k / corners) * 2 * Math.PI) * r];
    return at.map((x, i) => x + u[i]! * c + v[i]! * s) as Vec;
  });
}
