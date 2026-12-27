import { type ColorSpace, DataTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping } from "three";

// Noise that repeats without a seam, for the small unevenness of real surfaces. Drawn once, on the processor.

const hash = (x: number, y: number, seed: number) => {
  let mixed = Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263) ^ Math.imul(seed + 1, 2147483647);
  mixed = Math.imul(mixed ^ (mixed >>> 13), 1274126177);
  return ((mixed ^ (mixed >>> 16)) >>> 0) / 4294967296;
};
const ease = (f: number) => f * f * f * (f * (f * 6 - 15) + 10);

/** Even noise at `x`, `y`, 0 to 1, that repeats after `wide` and `high`. */
export function value(x: number, y: number, wide: number, high: number, seed: number): number {
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const [u, v] = [ease(x - i), ease(y - j)];
  const at = (a: number, b: number) => hash(((a % wide) + wide) % wide, ((b % high) + high) % high, seed);
  return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
}

/** Clouds over a tile from 0 to 1, big ones first: `first` of them to a side, in `octaves` sizes. */
export function clouds(x: number, y: number, first: number, seed: number, octaves = 7): number {
  let [sum, share, period] = [0, 0.5, first];
  for (let octave = 0; octave < octaves; octave++, period *= 2, share *= 0.54) sum += share * value(x * period, y * period, period, period, seed + octave);
  return Math.min(1, Math.max(0, (sum - 0.52) * 1.9 + 0.5));
}

export const smooth = (from: number, to: number, at: number) => {
  const share = Math.min(1, Math.max(0, (at - from) / (to - from)));
  return share * share * (3 - 2 * share);
};

/** How long the work may hold the page up at a time. A frame has 16 ms. */
const HOLD_MS = 10;
let since = 0;
/** Lets the page draw and answer, once the work has held it up for long enough. */
export async function breathe() {
  if (performance.now() - since < HOLD_MS) return;
  await new Promise((next) => setTimeout(next));
  since = performance.now();
}

/** A picture of `size` pixels a side that repeats, from what `paint` says of each place in it: 0 to 1, red, green, blue and how much of it. */
export async function tile(size: number, paint: (x: number, y: number) => readonly [number, number, number, number?], colorSpace: ColorSpace = NoColorSpace): Promise<DataTexture> {
  const data = new Uint8Array(size * size * 4);
  for (let row = 0; row < size; row++) {
    await breathe();
    for (let column = 0; column < size; column++) {
      const [r, g, b, a = 1] = paint(column / size, row / size);
      data.set([r, g, b, a].map((one) => Math.round(Math.min(1, Math.max(0, one)) * 255)), (row * size + column) * 4);
    }
  }
  const made = new DataTexture(data, size, size);
  Object.assign(made, { colorSpace, wrapS: RepeatWrapping, wrapT: RepeatWrapping, magFilter: LinearFilter, minFilter: LinearMipmapLinearFilter, generateMipmaps: true, needsUpdate: true });
  return made;
}

/** The slopes of a relief as a picture: `height` in metres at each place of a tile `wide` metres to a side. `steep` is the slope at full colour. */
export async function relief(size: number, wide: number, steep: number, height: (x: number, y: number) => number): Promise<DataTexture> {
  const heights = new Float32Array(size * size);
  for (let row = 0; row < size; row++) {
    await breathe();
    for (let column = 0; column < size; column++) heights[row * size + column] = height(column / size, row / size);
  }
  const at = (x: number, y: number) => heights[(((y % size) + size) % size) * size + (((x % size) + size) % size)]!;
  const apart = (2 * wide) / size;
  return tile(size, (x, y) => {
    const [column, row] = [Math.round(x * size), Math.round(y * size)];
    const [u, v] = [(at(column - 1, row) - at(column + 1, row)) / apart / steep, (at(column, row - 1) - at(column, row + 1)) / apart / steep];
    return [u * 0.5 + 0.5, v * 0.5 + 0.5, 1];
  });
}
