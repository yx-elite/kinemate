import { expect, it } from "vitest";
import { changePlan, stepOf, withStep } from "./plan-change.ts";
import { smallPlan } from "./plan.test-data.ts";

const ports = (plan: ReturnType<typeof smallPlan>, part: string) => plan.parts.find(({ id }) => id === part)!.ports!.map(({ name }) => name);

it("puts new ports beside those a part has, and takes one away by its name", () => {
  const plan = smallPlan();
  const more = changePlan(plan, { parts: [{ id: "base", ports: [{ name: "side", at: [0, 40, 10], out: "+y" }], name: "Base Plate" }] });
  expect(ports(more, "base")).toEqual(["foot", "top", "threads", "side"]);
  expect(more.parts[0]).toMatchObject({ name: "Base Plate", blocks: plan.parts[0]!.blocks });
  expect(ports(changePlan(more, { remove: ["base.threads"] }), "base")).toEqual(["foot", "top", "side"]);
  expect(ports(changePlan(more, { remove: ["base.threads"] }), "cover")).toEqual(ports(plan, "cover"));
});

it("keeps a step so small that it holds only what changed, and plays it again exactly", () => {
  const was = smallPlan();
  const now = changePlan(was, { remove: ["screw"], sizes: [{ ...was.sizes[0]!, value: 90 }], notes: ["The load is a guess."] });
  const step = stepOf(was, now);
  expect(Object.keys(step).sort()).toEqual(["gone", "notes", "parts", "sizes"]);
  expect(step.parts).toEqual([]);
  expect(withStep(was, step)).toEqual(now);
});
