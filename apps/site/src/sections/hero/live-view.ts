// The cell in 3D, as the picture on the laptop has it: the same place, the same camera and the same light. Loaded only when somebody turns it.
import type { View } from "../../shared/live/live.ts";
import { media } from "../../site.ts";
import motion from "./cell-motion.json";

const X = [-5.2, 3.9],
  Y = [-2.15, 2.5],
  Z = [0, 2.9];
export const CELL_VIEW: View = {
  model: media("hero/cell.glb"),
  motion: motion as unknown as View["motion"],
  floor: 0.01501,
  darkLight: { brightness: 0.7, reflections: 1, fill: 0.68, sunStrength: 1.75 },
  shot: { at: [-0.55, -0.1, -0.44], round: -58, high: 15, far: 11.7 },
  // The corners of the whole cell.
  keeps: X.flatMap((x) => Y.flatMap((y) => Z.map((z) => [x, y, z] as const))),
};
