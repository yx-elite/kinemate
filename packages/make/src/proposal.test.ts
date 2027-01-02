import type { MakePlan } from "@kinemate/schema";
import { expect, test } from "vitest";
import { withGroups } from "./groups.ts";
import { NO_PLAN } from "./plan-change.ts";
import { proposalOf } from "./proposal.ts";
import { resolvePlan } from "./resolve.ts";

test("what follows many turns of its leader ends at its limit, not a hair past it", () => {
  const two = withGroups(NO_PLAN, [{ id: "crank", group: "rotary_base", on: "ground", with: {} }, { id: "table", group: "rotary_base", on: "crank_table.top", with: {} }], false);
  const plan: MakePlan = {
    ...two,
    joints: two.joints.map((joint) => (joint.id === "crank_move" ? { ...joint, to: "360 * 36" } : { ...joint, from: -360, to: 0, follows: { joint: "crank_move", ratio: "-1 / 36" } })),
    cycle: [{ id: "turns", joint: "crank_move", to: "360 * 36", time: 36, why: "Test." }],
  };
  const { machine, problems } = resolvePlan(plan);
  expect(problems).toEqual([]);
  expect(machine!.joints[1]!.follows!.ratio * 360 * 36).toBeLessThan(-360);
  expect(proposalOf(machine!, (copy) => copy).cycle.map((step) => "to" in step && step.to)).toEqual([12960, 0]);
});
