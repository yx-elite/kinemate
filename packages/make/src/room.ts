import type { Flat } from "./flat.ts";

// How a drawing stands in the free part of the stage: as big as it can be with clear air on all four sides, and in the middle with all that belongs
// to it, also its sizes, signs and names. The sketch of an idea and the drawing of the plan share these sums.

export type Bounds = { from: Flat; to: Flat };
type Size = { width: number; height: number };

/** The air on a big stage, in pixels, and its share of a small one. */
const AIR = { side: 96, top: 72 };
const SHARE = { side: 0.092, top: 0.1 };
/** The air at each side, and over and under it. */
export const airOf = ({ width, height }: Size) => ({ side: Math.round(Math.min(AIR.side, width * SHARE.side)), top: Math.round(Math.min(AIR.top, height * SHARE.top)) });

/** How wide a letter of a drawing's words is about, and how far they reach over and under the line they stand on, in pixels. */
const LETTER = { wide: 6.4, up: 10, down: 3 };
/** The room some words take that start, end or have their middle at a spot. */
export function wordsIn([x, y]: Flat, text: string, side: "start" | "middle" | "end" = "start"): Bounds {
  const long = text.length * LETTER.wide;
  const from = side === "start" ? x : side === "end" ? x - long : x - long / 2;
  return { from: [from, y - LETTER.up], to: [from + long, y + LETTER.down] };
}
export const round = (points: readonly Flat[], by = 0): Bounds => points.reduce<Bounds>((all, [x, y]) => together(all, { from: [x - by, y - by], to: [x + by, y + by] }), NOTHING);
export const NOTHING: Bounds = { from: [Infinity, Infinity], to: [-Infinity, -Infinity] };
export const together = (a: Bounds, b: Bounds): Bounds => ({ from: [Math.min(a.from[0], b.from[0]), Math.min(a.from[1], b.from[1])], to: [Math.max(a.to[0], b.to[0]), Math.max(a.to[1], b.to[1])] });

/** The least scale of a drawing, in pixels for a mm. */
const LEAST = 0.01;
/**
 * The biggest scale at which all of a drawing stands within the air, and how far it must go to stand in the middle, in whole pixels. `at` is the room it takes at a
 * scale. Its lines grow with the scale and its words don't, so two looks say nearly everything, and the next ones mend what is left.
 */
export function fitIn(stage: Size, at: (scale: number) => Bounds, guess: number): { scale: number; by: Flat; box: Bounds } {
  const air = airOf(stage);
  const room = [Math.max(20, stage.width - 2 * air.side), Math.max(20, stage.height - 2 * air.top)] as const;
  const sizeAt = (scale: number) => {
    const { from, to } = at(scale);
    return [to[0] - from[0], to[1] - from[1]] as const;
  };
  let scale = Math.max(LEAST, guess);
  for (let k = 0; k < 4; k++) {
    const [now, half] = [sizeAt(scale), sizeAt(scale / 2)];
    const most = [0, 1].map((i) => {
      const grows = (now[i]! - half[i]!) / (scale / 2);
      return grows > 1e-9 ? (room[i]! - (now[i]! - grows * scale)) / grows : Infinity;
    });
    const next = Math.max(LEAST, Math.min(...most, scale * 50));
    const done = Math.abs(next - scale) < scale * 1e-4;
    scale = next;
    if (done) break;
  }
  const box = at(scale);
  return { scale, box, by: [Math.round((stage.width - box.from[0] - box.to[0]) / 2), Math.round((stage.height - box.from[1] - box.to[1]) / 2)] };
}
