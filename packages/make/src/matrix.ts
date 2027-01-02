/** A place in space: 3 rows of 4, row after row, for x, y, z and the way there. Millimetres. */
export type Matrix = [number, number, number, number, number, number, number, number, number, number, number, number];
export type Vec = [number, number, number];

export const SAME: Matrix = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];

/** First `b`, then `a`. */
export function times(a: Matrix, b: Matrix): Matrix {
  const out = [...SAME] as Matrix;
  for (let r = 0; r < 3; r++)
    for (let c = 0; c < 4; c++) out[r * 4 + c] = tidy(a[r * 4]! * b[c]! + a[r * 4 + 1]! * b[4 + c]! + a[r * 4 + 2]! * b[8 + c]! + (c === 3 ? a[r * 4 + 3]! : 0));
  return out;
}

/** The way back, for a place that only turns and moves. */
export function back(m: Matrix): Matrix {
  const [a, b, c, x, d, e, f, y, g, h, i, z] = m;
  return [a, d, g, -(a * x + d * y + g * z), b, e, h, -(b * x + e * y + h * z), c, f, i, -(c * x + f * y + i * z)];
}

export const moved = ([x, y, z]: Vec): Matrix => [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z];

/** A turn of `degrees` about `axis` through `origin`. */
export function turned(axis: Vec, degrees: number, [ox, oy, oz]: Vec = [0, 0, 0]): Matrix {
  const [x, y, z] = unit(axis);
  const angle = (degrees * Math.PI) / 180;
  const [s, c] = [Math.sin(angle), Math.cos(angle)];
  const t = 1 - c;
  const turn: Matrix = [t * x * x + c, t * x * y - s * z, t * x * z + s * y, 0, t * x * y + s * z, t * y * y + c, t * y * z - s * x, 0, t * x * z - s * y, t * y * z + s * x, t * z * z + c, 0];
  return times(moved([ox, oy, oz]), times(turn, moved([-ox, -oy, -oz])));
}

/** A frame at `at` with `z` as its third axis and `x` as its first. */
export function frame(at: Vec, z: Vec, x: Vec): Matrix {
  const y = cross(z, x);
  return [x[0], y[0], z[0], at[0], x[1], y[1], z[1], at[1], x[2], y[2], z[2], at[2]];
}

export const point = (m: Matrix, [x, y, z]: Vec): Vec => [m[0] * x + m[1] * y + m[2] * z + m[3], m[4] * x + m[5] * y + m[6] * z + m[7], m[8] * x + m[9] * y + m[10] * z + m[11]].map(tidy) as Vec;
export const direction = (m: Matrix, [x, y, z]: Vec): Vec => [m[0] * x + m[1] * y + m[2] * z, m[4] * x + m[5] * y + m[6] * z, m[8] * x + m[9] * y + m[10] * z].map(tidy) as Vec;
export const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]].map(tidy) as Vec;
export const dot = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const add = (a: Vec, b: Vec, by = 1): Vec => [a[0] + b[0] * by, a[1] + b[1] * by, a[2] + b[2] * by];
export function unit(v: Vec): Vec {
  const length = Math.hypot(...v);
  return [v[0] / length, v[1] / length, v[2] / length];
}

/** Takes away what a computer's rounding adds, such as 6e-17, and never gives -0. */
const tidy = (x: number) => Math.round(x * 1e7) / 1e7 || 0;
