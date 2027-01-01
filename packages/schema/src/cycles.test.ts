import { readFileSync } from "node:fs";
import { inEnglish } from "@kinemate/words";
import { describe, expect, it } from "vitest";
import { Proposal } from "./ai-run.ts";
import { type CyclesFile, cycleOf, cyclesOf, FIRST_CYCLE, leftToCheck, mainCycle, putCycle, SavedMotion } from "./cycles.ts";
import type { UpdateQuestion } from "./keep-work.ts";
import { applyChanges, mergeProposal, type MotionFile, motionStamp } from "./motion.ts";
import { problemsOf } from "./said.ts";
import { asCurrentFile, CurrentFile } from "./version.ts";

const proposal = Proposal.parse(JSON.parse(readFileSync(new URL("../test/proposal-problems.json", import.meta.url), "utf-8")).proposal);
const one: MotionFile = { ...mergeProposal(null, "p001", proposal), target: 12 };
const lost: UpdateQuestion = { id: "lost:arm", things: ["arm"], asks: "lost", old: ["Conveyor/Arm:1"], suggested: null } as never;
const reach: UpdateQuestion = { id: "reach:s2", things: ["stop1"], asks: "reach" } as never;
const { format: _, fromProposal, steps, target: _target, ...shared } = one;
const three: CyclesFile = {
  ...shared,
  format: 2,
  cycles: [
    { id: "c1", name: "Normal", fromProposal, steps, target: 12 },
    { id: "c2", name: "Reject", steps: [], target: 9 },
    { id: "c3", steps: steps.slice(0, 1) },
  ],
};
const problems = (file: unknown) => problemsOf(SavedMotion.safeParse(file).error!).map(inEnglish);

describe("the cycles of a motion.json", () => {
  it("has one cycle in a file of format 1, which stays as it is", () => {
    expect(cyclesOf(one)).toEqual([{ id: FIRST_CYCLE, fromProposal, steps, target: 12 }]);
    expect(cyclesOf(null)).toEqual([]);
    expect(mainCycle(one)).toBe(one);
    expect(cycleOf(one, FIRST_CYCLE)).toBe(one);
    expect(cycleOf(one, "c2")).toBeUndefined();
    expect(putCycle(one, undefined, { ...one, target: 5 })).toEqual({ ...one, target: 5 });
    expect(() => putCycle(one, "c2", one)).toThrow();
  });

  it("gives each cycle as a motion of its own, and puts it back without touching the others", () => {
    expect(mainCycle(three)).toEqual(one);
    expect(cycleOf(three, "c3")).toEqual({ ...shared, format: 1, steps: steps.slice(0, 1) });
    for (const { id } of three.cycles) {
      expect(putCycle(three, id, cycleOf(three, id)!)).toEqual(three);
      const changed = putCycle(three, id, { ...cycleOf(three, id)!, target: 3 }) as CyclesFile;
      expect(changed.cycles.map(({ target }) => target)).toEqual(three.cycles.map((cycle) => (cycle.id === id ? 3 : cycle.target)));
      expect(changed.cycles.filter((cycle) => cycle.id !== id)).toEqual(three.cycles.filter((cycle) => cycle.id !== id));
    }
    expect(() => putCycle(three, "c4", one)).toThrow();
  });

  it("keeps a question about steps with its cycle, and every other for all of them", () => {
    const asked = putCycle(three, "c2", { ...cycleOf(three, "c2")!, toCheck: [lost, reach] }) as CyclesFile;
    expect(asked.toCheck).toEqual([lost]);
    expect(asked.cycles.map(({ toCheck }) => toCheck)).toEqual([undefined, [reach], undefined]);
    expect(cycleOf(asked, "c1")!.toCheck).toEqual([lost]);
    expect(cycleOf(asked, "c2")!.toCheck).toEqual([lost, reach]);
    expect(leftToCheck(asked)).toEqual([lost, reach]);
  });

  it("stamps each cycle by itself, so a change of one is no change of another", () => {
    const changed = putCycle(three, "c1", applyChanges(one, [{ change: "target", target: 3 }]));
    expect(motionStamp(cycleOf(changed, "c1")!)).not.toBe(motionStamp(cycleOf(three, "c1")!));
    expect(motionStamp(cycleOf(changed, "c2")!)).toBe(motionStamp(cycleOf(three, "c2")!));
  });

  it("refuses a file whose cycles don't fit what moves, and says which cycle", () => {
    expect(SavedMotion.parse(three)).toEqual(three);
    const without = putCycle(three, "c2", { ...cycleOf(three, "c2")!, groups: one.groups.filter(({ id }) => id !== "arm") });
    expect(problems(without).some((said) => said.includes("Normal"))).toBe(true);
    expect(problems(without).some((said) => said.includes("Reject"))).toBe(false);
    expect(problems({ ...three, cycles: [three.cycles[0], three.cycles[0]] })).toHaveLength(1);
    expect(SavedMotion.safeParse({ ...three, cycles: [] }).success).toBe(false);
  });
});

describe("current.json", () => {
  const current = (motion: SavedMotion | null) => asCurrentFile({ revision: "rev01", mark: "m", machine: { motion, look: { format: 1 }, placement: { format: 1, up: "z" } } } as never);
  it("is of format 2 only while the motion is, so an older Kinemate reads every other", () => {
    expect(current(null).format).toBe(1);
    expect(current(one).format).toBe(1);
    expect(current(three).format).toBe(2);
    const { machine: __, ...settled } = current(three);
    expect(asCurrentFile(settled).format).toBe(1);
    expect(CurrentFile.safeParse({ ...current(three), format: 1 }).success).toBe(false);
  });
});
