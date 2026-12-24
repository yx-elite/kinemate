import { type MotionStep, timing } from "@kinemate/schema";

/** How long a stretch of the cycle has to be lively, in seconds. */
const STRETCH = 12;

/**
 * Where in the cycle the most goes on, in seconds: the start of the liveliest stretch, so a machine that shows for
 * a moment shows its best. A stretch counts the seconds its steps run in it, all together.
 */
export function busiest(steps: readonly Pick<MotionStep, "id" | "start" | "time">[]): number {
  const { times, cycle } = timing(steps);
  const all = [...times.values()];
  const lively = (from: number) => all.reduce((sum, { start, end }) => sum + Math.max(0, Math.min(end, from + STRETCH) - Math.max(start, from)), 0);
  let best = { from: 0, sum: lively(0) };
  for (const { start } of all) {
    // A stretch that runs past the end would start the cycle again halfway.
    if (start > Math.max(0, cycle - STRETCH)) continue;
    const sum = lively(start);
    if (sum > best.sum + 1e-6 || (Math.abs(sum - best.sum) <= 1e-6 && start < best.from)) best = { from: start, sum };
  }
  return best.from;
}
