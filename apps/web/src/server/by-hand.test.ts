import { TWO_PART_PROPOSAL } from "@kinemate/ai/testing";
import { type LookFile, mergeProposal, type MotionFile, Proposal, type RunEvent } from "@kinemate/schema";
import type { Machine } from "@kinemate/workspace";
import { expect, it } from "vitest";
import { editsByHand } from "./by-hand";

const proposal = Proposal.parse(TWO_PART_PROPOSAL);
const motion = mergeProposal(null, "p001", proposal);
const [step] = motion.steps;
const at = (steps: MotionFile["steps"], look: Partial<LookFile> = {}): Machine => ({ motion: { ...motion, steps }, look: { format: 1, ...look }, placement: { format: 1 } });
const was = at([step!]);
/** Kinora made the step last `time` seconds. */
const kinoras = (time: number): RunEvent[] => [
  { type: "change", id: "1.c1", why: "Quick.", ask: false, steps: [{ id: "s1", before: step!, after: { ...step!, time, by: "kinora" } }] },
  { type: "change-end", id: "1.c1", result: "applied", steps: [{ id: "s1", before: step!, after: { ...step!, time, by: "kinora" } }] },
];

it("counts what somebody changed besides Kinora", () => {
  const added = { ...step!, id: "s2", by: "you" as const };
  expect(editsByHand(was, was, [], [])).toBe(0);
  expect(editsByHand(was, at([{ ...step!, time: 2, by: "you" }, added], { light: { scene: "lab" }, style: { visual: "outline" } }), [], [])).toBe(4);
  expect(editsByHand(was, at([]), [], [])).toBe(1);
});

it("counts neither her changes, nor a proposal you accepted, nor an approval", () => {
  const made = { ...step!, time: 0.1, by: "kinora" as const };
  expect(editsByHand(was, at([made]), kinoras(0.1), [])).toBe(0);
  expect(editsByHand({ ...was, motion: null }, was, [], [proposal])).toBe(0);
  expect(editsByHand(was, at([{ ...step!, approved: { by: "Engineer A", at: "2026-12-30T10:00:00.000Z" } }]), [], [])).toBe(0);
  // What you changed on top of hers counts.
  expect(editsByHand(was, at([{ ...made, time: 3, by: "you" }]), kinoras(0.1), [])).toBe(1);
});
