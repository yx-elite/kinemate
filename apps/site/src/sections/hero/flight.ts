// The way from the laptop's screen to the whole window, as when a camera walks straight on towards it.
import { mix } from "../../shared/math.ts";
import type { Point } from "../../shared/perspective.ts";
import { SCREEN } from "./layout.ts";

export type Window = { width: number; height: number };
const SHAPE = SCREEN.height / SCREEN.width,
  /** How much wider than the window the film may get at the end. More would cut the machine. */
  WIDEST = 1.14,
  /** The share of what is cut that is cut at the top. The machine stands low in the picture. */
  HIGHER = 0.08;

/** The film at the end of the way. It is wider than the laptop's screen, so there it has a dark bar over and under it. At the end it fills the window:
    a flat window cuts a little off its top and foot, a tall one off its sides, and one that is taller still shows dark bars. */
export function endOf({ width, height }: Window) {
  const wide = Math.round(Math.min(Math.max(width, (height * 16) / 9), width * WIDEST)),
    over = (wide * 9) / 16 - height;
  return { wide, tall: wide * SHAPE, middle: [width / 2, height / 2 - Math.max(over, 0) * HIGHER] as Point };
}

/** The corners of the screen at `t`, from 0 on the laptop (`start`) to 1 flat in the window. */
export function cornersAt(t: number, start: readonly Point[], end: ReturnType<typeof endOf>): Point[] {
  const middle = [0, 1].map((i) => start.reduce((sum, corner) => sum + corner[i], 0) / 4),
    size = (start[1][0] - start[0][0] + start[2][0] - start[3][0]) / 2,
    grow = end.wide / size,
    by = grow ** t,
    flat = [
      [-0.5, -SHAPE / 2],
      [0.5, -SHAPE / 2],
      [0.5, SHAPE / 2],
      [-0.5, SHAPE / 2],
    ];
  // One point of the picture stays where it is on the whole way.
  const [x, y] = end.middle.map((to, i) => {
    const still = (to - grow * middle[i]) / (1 - grow);
    return still + (middle[i] - still) * by;
  });
  return start.map(([left, top], i) => [
    x + mix((left - middle[0]) / size, flat[i][0], t) * size * by,
    y + mix((top - middle[1]) / size, flat[i][1], t) * size * by,
  ]);
}
