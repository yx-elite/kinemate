import type { Step } from "@kinemate/schema";

const MB = 1_000_000;

/**
 * How many bytes of STEP text each step that can't count gets through in a second. OpenCascade
 * reads a file in one long call that can't report back, so for these steps the screen shows an
 * estimate from the file size. Measured on dense Inventor files on an Apple M4, warm (see
 * docs/geometry.md). A slower computer just shows "almost done" for longer.
 */
const SPEED: Partial<Record<Step, number>> = { read: 45 * MB, shapes: 8 * MB };

/** Bytes of STEP text a second when "read" opens the fast reopen copy, measured the same way. "shapes" is then skipped. */
const REOPEN_SPEED = 84 * MB;

/** An estimate never shows more than this until the step really ends. */
const MOST = 0.95;

/** How far a step that can't count is likely to be, after `seconds`, and about how long it has left. */
export type Estimate = { progress: number; secondsLeft: number };

/**
 * The estimate for `step` on a STEP file of `stepBytes`, or for "read" opening its fast reopen copy
 * when `reopen` is set. Undefined for a step that counts, or is quick.
 */
export function estimateStep(step: Step, stepBytes: number, seconds: number, { reopen = false } = {}): Estimate | undefined {
  const speed = reopen && step === "read" ? REOPEN_SPEED : SPEED[step];
  if (!speed) return undefined;
  const expected = stepBytes / speed;
  return { progress: Math.min(MOST, seconds / expected), secondsLeft: Math.max(0, expected - seconds) };
}
