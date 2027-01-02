import type { MakePlan, PlanGroup } from "@kinemate/schema";
import { expect, it } from "vitest";
import { driveLoads } from "./drive-loads.ts";
import { withGroups } from "./groups.ts";
import { NO_PLAN } from "./plan-change.ts";
import { resolvePlan } from "./resolve.ts";
import { workOutSums } from "./sums.ts";

/** A group that goes there and back, with a load of `kg` whose middle is where `at` says, seen from the plate or table it is screwed to. */
function loaded(group: PlanGroup["group"], chosen: PlanGroup["with"], kg: number, at: [number, number, number], more: Partial<PlanGroup> = {}) {
  const plan = withGroups(NO_PLAN, [{ id: "unit", group, on: "ground", with: chosen, ...more }], true);
  const cube = [at.map((x) => x - 1), at.map((x) => x + 1)] as [[number, number, number], [number, number, number]];
  const holder = group === "guided_push" ? "unit_plate" : "unit_table";
  const load: MakePlan["parts"][number] = { id: "load", name: "Load", kind: "product", does: "Weighs.", colour: "product", mass: kg, blocks: [{ shape: "box", from: cube[0], to: cube[1] }], ports: [{ name: "foot", at: [0, 0, 0], out: group === "guided_push" ? "-x" : "-z" }], places: [{ port: "foot", on: group === "guided_push" ? `${holder}.face` : `${holder}.top` }] };
  const { id, to } = plan.joints[0]!;
  const whole: MakePlan = { ...plan, parts: [...plan.parts, load], cycle: [{ id: "there", joint: id, to, time: 2, why: "Test." }, { id: "back", joint: id, to: 0, time: 2, after: "there", why: "Test." }] };
  const { machine, problems } = resolvePlan(whole);
  expect(problems).toEqual([]);
  return { plan: whole, machine: machine! };
}

it("adds up what a load does to the guide of a guided cylinder", () => {
  // Bore 32, stroke 100: 150 N at 50 mm before the plate. The pushing plate is 12 mm thick and weighs about 0.23 kg.
  const light = driveLoads(loaded("guided_push", { bore: 32, stroke: 100 }, 5, [38, 0, 0]).machine)[0]!;
  expect(light.ok).toBe(true);
  expect(light.value).toBeGreaterThan(Math.round((5 * 9.81 * 100) / 150));
  expect(light.value).toBeLessThan(40);
  // The same load to one side turns the plate as well: 49 N at 200 mm is more than the 5.8 Nm of the sheet.
  const aside = driveLoads(loaded("guided_push", { bore: 32, stroke: 100 }, 5, [38, 200, 0]).machine)[0]!;
  expect(aside.ok).toBe(false);
  expect(aside.why).toContain("turning 9.8");
});

it("tells a load that is too heavy for the guide, and one that only hangs too far out", () => {
  const faults = (kg: number, out: number) => {
    const { plan, machine } = loaded("guided_push", { bore: 32, stroke: 100 }, kg, [out, 0, 0]);
    return workOutSums(plan, machine).problems.map(({ text }) => text).filter((text) => text.includes("guide of its cylinder"));
  };
  expect(faults(10, 38)).toEqual([]);
  expect(faults(18, 38)[0]).toContain("must be at most 100");
  expect(faults(10, 400)[0]).toContain("Side force");
});

it("checks the torque of a rotary drive and what it must stop", () => {
  const sums = (kg: number, x: number, time = 2) => {
    const { machine } = loaded("rotary_base", { size: 25, table_d: 300 }, kg, [x, 0, 10]);
    return driveLoads({ ...machine, steps: machine.steps.map((step) => ({ ...step, time, start: step.start ? time : 0 })) });
  };
  expect(sums(1, 50).map(({ ok }) => ok)).toEqual([true, true]);
  // 5 kg at 200 mm: 2000 kg·cm², and the table on top of it.
  const [torque, inertia] = sums(5, 200);
  expect(torque!.ok).toBe(true);
  expect(inertia!.ok).toBe(false);
  expect(inertia!.value).toBeGreaterThan(2000);
  expect(inertia!.value).toBeLessThan(2450);
  expect(sums(5, 200, 0.3)[0]!.ok).toBe(false);
});
