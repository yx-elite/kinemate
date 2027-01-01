import { TWO_PART_PROPOSAL } from "@kinemate/ai/testing";
import { changeCycles, type CyclesChange, type LookFile, mergeProposal, type MotionFile, Proposal, type RunEvent, type SavedMotion } from "@kinemate/schema";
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
  expect(editsByHand({ ...was, motion: null }, was, [], [{ proposal }])).toBe(0);
  expect(editsByHand(was, at([{ ...step!, approved: { by: "Engineer A", at: "2026-12-30T10:00:00.000Z" } }]), [], [])).toBe(0);
  // What you changed on top of hers counts.
  expect(editsByHand(was, at([{ ...made, time: 3, by: "you" }]), kinoras(0.1), [])).toBe(1);
});

it("counts every cycle of a machine that has several: each edit in one, a new name, and one that came or went", () => {
  const change = (on: Machine, ...changes: CyclesChange[]): Machine => ({ ...on, motion: changeCycles(on.motion, changes)! });
  const reject = { id: "c2", name: "Reject", steps: [step!] };
  const two = change(was, { change: "add", cycle: reject, at: 1 });
  expect(editsByHand(was, two, [], [])).toBe(1);
  expect(editsByHand(two, change(two, { change: "name", id: "c2", name: "Scrap" }), [], [])).toBe(1);
  const slower = (motion: SavedMotion | null): SavedMotion => { if (motion?.format !== 2) throw new Error("One cycle."); return { ...motion, cycles: motion.cycles.map((cycle) => ({ ...cycle, steps: [{ ...step!, time: 0.1, by: "kinora" }] })) }; };
  // Kinora's change is in the main cycle. The same one in the other is somebody's own.
  expect(editsByHand(two, { ...two, motion: slower(two.motion) }, kinoras(0.1), [])).toBe(1);
});
