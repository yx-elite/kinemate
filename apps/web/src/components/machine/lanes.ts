import { type MotionFile, timing } from "@kinemate/schema";
import { sectionsOf } from "@/components/motion/timeline/layout";
import { type Hue, huesOf } from "@/components/motion/timeline/rows";

/** One row of the small timeline: when it moves, as shares of the cycle from 0 to 1. */
export type Lane = { id: string; name: string; hue: Hue; runs: { from: number; to: number }[] };

/** The most rows the small timeline has. */
const MOST = 5;
/** Two runs nearer than this share of the cycle are drawn as one: there is no pixel between them. */
const NEAR = 0.004;

/** How long a lane moves, as a share of the cycle. */
const busy = ({ runs }: Lane) => runs.reduce((sum, { from, to }) => sum + to - from, 0);

/**
 * The cycle as a small picture of its timeline: the rows that move the most, in the order and the colours they have on the
 * Motion page. What is carried and what only follows a belt is left out.
 */
export function lanesOf(motion: Pick<MotionFile, "belts" | "groups" | "stations" | "steps">): Lane[] {
  const { times, cycle } = timing(motion.steps);
  if (cycle === 0) return [];
  const sections = sectionsOf(motion, times);
  const hues = huesOf(sections, motion);
  const lanes = sections.flatMap(({ rows }) =>
    rows.flatMap((row): Lane[] => {
      if (row.kind === "carried" || row.steps.length === 0) return [];
      const runs: Lane["runs"] = [];
      for (const { start, end } of row.steps.map((step) => times.get(step.id)!).sort((a, b) => a.start - b.start)) {
        const last = runs.at(-1);
        if (last && start / cycle - last.to < NEAR) last.to = Math.max(last.to, end / cycle);
        else runs.push({ from: start / cycle, to: end / cycle });
      }
      return [{ id: row.id, name: row.name, hue: hues.get(row.id) ?? "grey", runs }];
    }),
  );
  const most = new Set(lanes.toSorted((a, b) => busy(b) - busy(a)).slice(0, MOST));
  return lanes.filter((lane) => most.has(lane));
}

/** A lane's runs as the path of an SVG 1000 wide and 1 high, each at least 3 wide so a short move still shows. */
export const lanePath = ({ runs }: Pick<Lane, "runs">) => runs.map(({ from, to }) => `M${(from * 1000).toFixed(1)} 0h${Math.max(3, (to - from) * 1000).toFixed(1)}v1h-${Math.max(3, (to - from) * 1000).toFixed(1)}z`).join("");
