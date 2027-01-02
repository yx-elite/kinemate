import { describe, expect, it } from "vitest";
import { smallPlan } from "./plan.test-data.ts";
import { changePlan } from "./plan-change.ts";
import { readPlan } from "./read-plan.ts";

describe("readPlan", () => {
  it("takes a number or a list written as text for what it is", () => {
    const sent = { ...smallPlan(), sizes: JSON.stringify(smallPlan().sizes), joints: [{ ...smallPlan().joints[0]!, from: "0" }] };
    expect(readPlan(sent)).toMatchObject({ plan: { sizes: smallPlan().sizes } });
  });

  it("tells a fault by the id of its entry, not by its number in a list", () => {
    const sent = smallPlan();
    (sent.parts[1] as { kind: string }).kind = "drawn";
    expect(readPlan(sent)).toMatchObject({ plan: null, faults: [{ about: "parts[cover].kind" }] });
  });
});

describe("changePlan", () => {
  it("puts a changed entry in the old one's place, adds a new one and takes away", () => {
    const plan = smallPlan();
    const changed = changePlan(plan, { sizes: [{ ...plan.sizes[1]!, value: 70 }, { ...plan.sizes[1]!, name: "extra" }], remove: ["screw"] });
    expect(changed.sizes.map(({ name, value }) => [name, value])).toEqual([["plate", 80], ["lift", 70], ["extra", 50]]);
    expect(changed.parts.map(({ id }) => id)).toEqual(["base", "cover", "slide"]);
    expect(plan.parts).toHaveLength(4);
  });
});

it("says what is wrong with a step by the kind it comes nearest to", () => {
  const faultsOf = (step: object) => {
    const read = readPlan({ ...smallPlan(), cycle: [{ id: "take", time: 1, why: "As asked", ...step }] });
    return read.plan ? [] : read.faults.map(({ about }) => about);
  };
  expect(faultsOf({ hold: "slide", by: "cover" })).toEqual([]);
  expect(faultsOf({ hold: "slide" })).toEqual(["cycle[take].by"]);
  expect(faultsOf({ joint: "up" })).toEqual(["cycle[take].to"]);
});
