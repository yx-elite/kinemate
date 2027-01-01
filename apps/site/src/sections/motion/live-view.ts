// The rotary machine in 3D, as the pictures of the section have it. Loaded only when somebody gives the step a length of their own.
import type { View } from "../../shared/live/live.ts";
import { media } from "../../site.ts";
import { STEP } from "./cycle.ts";
// Its motion, its materials, and the parts of its guard, which don't show.
import rotary from "./rotary.json";

export const ROTARY: View = {
  ...(rotary as unknown as Pick<View, "motion" | "materials" | "hidden">),
  model: media("motion/rotary.glb"),
  floor: 0,
  darkLight: { brightness: 0.82, reflections: 1.45, fill: 1.1, sunStrength: 2 },
  shot: { at: [0.1, 0, 1.15], round: -40, high: 20, far: 2.9 },
};
/** Its motion with another time for the step that changes. */
export const motionWith = (time: number): View["motion"] => ({ ...ROTARY.motion, steps: ROTARY.motion.steps.map((step) => (step.id === STEP.id ? { ...step, time } : step)) });
