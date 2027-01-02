import type { MakeNeed } from "@kinemate/schema";
import { expect, it } from "vitest";
import { checkNeeds, measuredMachine, needFaults } from "./concept/index.ts";
import { cylinderSums } from "./cylinder-sums.ts";
import { point } from "./matrix.ts";
import { leverPlan, placed } from "./plan.test-data.ts";
import { cycleOf, jointsAt } from "./pose.ts";
import { resolvePlan } from "./resolve.ts";
import { workOutSums } from "./sums.ts";

const copyOf = (machine: ReturnType<typeof placed>, part: string) => machine.parts.find(({ id }) => id === part)!.copies[0]!;

it("moves a lever and the cylinder that swings under it as one loop", () => {
  const machine = placed(leverPlan());
  const at = jointsAt(machine, 1);
  expect(at.tip).toBeCloseTo(45);
  // The pin, seen from the cylinder's foot at (100, 20), went from 100 mm beside the pivot at (0, 200) to 45 degrees over it.
  const pin = [100 * Math.cos(Math.PI / 4), 200 + 100 * Math.sin(Math.PI / 4)];
  expect(at.way).toBeCloseTo(Math.hypot(pin[0]! - 100, pin[1]! - 20) - 180, 1);
  expect(at.swing).toBeGreaterThan(3);
  const rod = copyOf(machine, "rod");
  const tip = point(cycleOf(machine).at(1)[rod.id]!, point(rod.place, [0, 0, 7.7]));
  expect(tip[0]).toBeCloseTo(pin[0]!, 1);
  expect(tip[2]).toBeCloseTo(pin[1]!, 1);
});

it("finds a pin no joint moves the other side of, and a loop that can't get so far", () => {
  expect(resolvePlan(leverPlan((plan) => (plan.joints[2]!.pin = { port: "tip", to: "frame" }))).problems[0]!.text).toContain("no joint moves");
  const far = resolvePlan(leverPlan((plan) => ((plan.joints[0]!.to = 400), ((plan.cycle[0] as { to: number }).to = 330))));
  expect(far.problems.length + (far.machine ? far.machine.steps.length : 0)).toBeGreaterThan(0);
});

it("works out the force of a cylinder against the lever it pushes, and tells one that is too weak", () => {
  const force = (sums: ReturnType<typeof cylinderSums>) => sums.find(({ unit }) => unit === "N")!;
  const good = force(cylinderSums(placed(leverPlan())));
  // 10 kg at 300 mm pushed at 100 mm: 294 N at rest, and the lever and the start on top of it.
  const least = Number(good.must!.match(/\d+/)![0]);
  expect(least).toBeGreaterThan(2 * 294);
  expect(least).toBeLessThan(2 * 460);
  expect(good.ok).toBe(true);
  // The same cylinder with 40 kg on it.
  const heavy = leverPlan((plan) => (plan.parts[2]!.mass = 40));
  const weak = workOutSums(heavy, placed(heavy));
  expect(force(weak.sums.filter(({ id }) => id.startsWith("cylinder"))).ok).toBe(false);
  expect(weak.problems.map(({ text }) => text).join()).toContain("at least");
});

it("measures the machine against what was asked", () => {
  const need = (measure: NonNullable<MakeNeed["measure"]>, value: number, is: MakeNeed["is"]): MakeNeed => ({ id: measure, label: measure, value, unit: "", is, from: "said", measure });
  const measured = measuredMachine(placed(leverPlan()));
  expect(measured.turn).toBeCloseTo(45);
  expect(measured.load).toBe(10);
  expect(measured.cycle_time).toBe(2);
  // The load goes round on 300 mm: about 0.7 of that up.
  expect(measured.lift).toBeGreaterThan(200);
  expect(measured.lift).toBeLessThan(230);
  expect(needFaults(checkNeeds([need("lift", 300, "least"), need("lift", 200, "least"), need("cycle_time", 1.5, "most")], measured))).toHaveLength(2);
});
