import type { MakePlan, PlanPart } from "@kinemate/schema";
import { expect, test } from "vitest";
import { foundIn, lookOverPlan } from "./look-over.ts";
import { changePlan, NO_PLAN } from "./plan-change.ts";
import { resolvePlan } from "./resolve.ts";
import { Told } from "./told.ts";

const block = (id: string, h: number, on: string, more: Partial<PlanPart["places"][number]> = {}): PlanPart => ({
  id,
  name: id,
  kind: "made",
  does: "Is there.",
  colour: "steel",
  blocks: [{ shape: "box", from: [-50, -40, 0], to: [50, 40, h] }],
  ports: [
    { name: "under", at: [0, 0, 0], out: "-z" },
    { name: "top", at: [0, 0, h], out: "+z" },
  ],
  places: [{ port: "under", on, ...more }],
});
const plan: MakePlan = { ...NO_PLAN, parts: [block("base", 20, "ground"), block("cover", 15, "base.top")], screws: [{ id: "holds", thread: "M6", through: "cover", into: "base", n: 4 }] };
const machineOf = (one: MakePlan) => resolvePlan(one).machine!;

test("an answer says where things stand once, then only what moved", () => {
  const told = new Told();
  expect(told.standing(machineOf(plan))).toBe("Where everything stands at rest (x, y, z from .. to):\nbase#1: -50..50, -40..40, 0..20\ncover#1: -50..50, -40..40, 20..35");
  expect(told.standing(machineOf(plan))).toBe("");
  const higher = changePlan(plan, { parts: [{ id: "cover", places: [{ port: "under", on: "base.top", gap: 0 }] }, block("hat", 5, "cover.top", { gap: 40 })] });
  expect(told.standing(machineOf(higher))).toBe("Where what is new or moved stands now at rest (x, y, z from .. to):\nhat#1: -50..50, -40..40, 75..80");
});

test("the screws a program put in are said once, in words", () => {
  const told = new Told();
  expect(told.fastened(machineOf(plan))).toBe("Put in with their holes:\n1. holds: 4 x M6 x 16 through cover into base, heads sunk, 85 x 65 apart");
  expect(told.fastened(machineOf(plan))).toBe("");
});

test("a fault is told in full once, and by its name while it stays", () => {
  const told = new Told();
  const [one, other] = [{ check: "clashes", about: "a", text: "stands in b" }, { check: "holes", about: "c", text: "has no screw" }] as const;
  expect(told.faults([one], "Found:")).toBe("Found:\n1. a: stands in b");
  expect(told.faults([one, other], "Found:")).toBe("Found:\n1. c: has no screw\n\nStill there, as said before: a (clashes).");
  expect(told.faults([], "Found:")).toBe("");
});

test("a part that hangs in the air says what is nearest, how far and which way", () => {
  const { machine } = lookOverPlan({ ...plan, screws: [], parts: [plan.parts[0]!, block("cover", 15, "base.top", { gap: 0.4 })] });
  const [fault] = foundIn(machine!, { clashes: [], floating: ["cover#1"], empty: [], grooves: [], pairs: 1, measured: 1, poses: 1, apart: 5 });
  expect(fault!.text).toBe('"cover#1" (cover) hangs in the air: it touches nothing that leads to the ground. The nearest part is "base#1", 0.4 mm along -z from it');
});
