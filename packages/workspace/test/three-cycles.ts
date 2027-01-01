import { readFile, writeFile } from "node:fs/promises";
import type { CyclesFile, MotionFile } from "@kinemate/schema";

// For tests of what may never happen: that a change of one cycle touches another. Nothing of Vitest is in it.

/** The motion of a machine that runs three cycles: `motion` as its main one, a slower one, and one with a single step. */
export function threeCycles({ format: _, fromProposal, steps, target, ...shared }: MotionFile): CyclesFile {
  return {
    format: 2,
    ...shared,
    cycles: [
      { id: "c1", name: "Normal", ...(fromProposal !== undefined && { fromProposal }), steps, ...(target !== undefined && { target }) },
      { id: "c2", name: "Reject", steps: steps.map((step) => ({ ...step, time: step.time * 2 })), target: 30 },
      { id: "c3", steps: steps.slice(0, 1) },
    ],
  };
}

/** Gives the module of a motion.json `file` three cycles, and that file as it is then. */
export async function saveThreeCycles(file: string): Promise<CyclesFile> {
  const three = threeCycles(JSON.parse(await readFile(file, "utf8")));
  await writeFile(file, `${JSON.stringify(three, null, 2)}\n`);
  return three;
}

/** Each cycle of a motion.json as its text has it, by its id: two that are equal are the same to the byte. */
export const cyclesIn = async (file: string): Promise<Record<string, string>> =>
  Object.fromEntries((JSON.parse(await readFile(file, "utf8")).cycles ?? []).map((cycle: { id: string }) => [cycle.id, JSON.stringify(cycle)]));
