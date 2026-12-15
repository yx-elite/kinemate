// Moves in space, from where something is drawn: the sums the cycle (places.ts) and the pins
// (linkage.ts) share. All in mm and degrees, in the drawing's frame.

/** A point or a direction, in mm in the drawing's frame. */
export type Point = readonly [number, number, number];

/**
 * A move in space, from where something is drawn: a turn, then a shift in mm, as the three rows of
 * a matrix, four numbers each.
 */
export type Move = readonly number[];
/** No move at all: where the drawing shows it. */
export const STILL: Move = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];

export const shift = ([x, y, z]: Point): Move => [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z];
/** `a` after `b`. Never name it `then`: a module that exports `then` looks like a promise, and `import()` of it never ends. */
export const after = (a: Move, b: Move): Move => {
  const out = new Array<number>(12);
  for (let row = 0; row < 3; row++) {
    for (let column = 0; column < 4; column++) out[row * 4 + column] = a[row * 4] * b[column] + a[row * 4 + 1] * b[4 + column] + a[row * 4 + 2] * b[8 + column] + (column === 3 ? a[row * 4 + 3] : 0);
  }
  return out;
};
/** The move that takes `move` back: its turn the other way, then its shift undone. */
export const undo = (m: Move): Move => {
  const turn = [m[0], m[4], m[8], m[1], m[5], m[9], m[2], m[6], m[10]];
  const at = (row: number) => -(turn[row * 3] * m[3] + turn[row * 3 + 1] * m[7] + turn[row * 3 + 2] * m[11]);
  return [turn[0], turn[1], turn[2], at(0), turn[3], turn[4], turn[5], at(1), turn[6], turn[7], turn[8], at(2)];
};
/** Where `move` puts a point. */
export const movedPoint = (m: Move, [x, y, z]: Point): Point => [m[0] * x + m[1] * y + m[2] * z + m[3], m[4] * x + m[5] * y + m[6] * z + m[7], m[8] * x + m[9] * y + m[10] * z + m[11]];
/** Where `move` points a direction: its turn alone. */
export const turned = (m: Move, [x, y, z]: Point): Point => [m[0] * x + m[1] * y + m[2] * z, m[4] * x + m[5] * y + m[6] * z, m[8] * x + m[9] * y + m[10] * z];
/** A turn of `degrees` about the line through `origin` along the unit direction `axis`. */
export const turnAbout = ([x, y, z]: Point, origin: Point, degrees: number): Move => {
  const angle = (degrees * Math.PI) / 180;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const k = 1 - c;
  const turn: Move = [c + x * x * k, x * y * k - z * s, x * z * k + y * s, 0, y * x * k + z * s, c + y * y * k, y * z * k - x * s, 0, z * x * k - y * s, z * y * k + x * s, c + z * z * k, 0];
  return after(shift(origin), after(turn, shift([-origin[0], -origin[1], -origin[2]])));
};
/** True for a move too small to see. */
export const isStill = (m: Move) => m.every((value, at) => Math.abs(value - STILL[at]) < 1e-9);

export const unit = (v: readonly number[]): Point => {
  const length = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / length, v[1] / length, v[2] / length];
};
export const dot = (a: Point, b: Point) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const minus = (a: Point, b: Point): Point => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const cross = (a: Point, b: Point): Point => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** What a slide or turn needs to be moved: its way, and for a turn the point it turns about. */
export type Joint = { kind: "slide"; axis: Point; modelledAt: number } | { kind: "turn"; axis: Point; origin: Point; modelledAt: number };

/** A slide or turn's own move when it stands at `at` on its travel: from where it is drawn, not counting what it is mounted on. */
export const jointMove = (joint: Joint, at: number): Move => {
  const by = at - joint.modelledAt;
  if (by === 0) return STILL;
  return joint.kind === "slide" ? shift(unit(joint.axis).map((value) => value * by) as unknown as Point) : turnAbout(unit(joint.axis), joint.origin, by);
};
