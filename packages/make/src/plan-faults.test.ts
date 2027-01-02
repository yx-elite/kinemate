import type { MakePlan } from "@kinemate/schema";
import { describe, expect, it } from "vitest";
import { lookOverPlan } from "./look-over.ts";
import { placed, portOf, smallPlan } from "./plan.test-data.ts";
import { planFaults } from "./plan-faults.ts";

const faultsOf = (change?: (plan: MakePlan) => void) => planFaults(placed(smallPlan(change))).map(({ about, text }) => `${about}: ${text}`).join("\n");

describe("the checks of a plan", () => {
  it("find nothing in a good plan", () => {
    expect(lookOverPlan(smallPlan()).faults).toEqual([]);
  });

  it("find a screw that ends in no thread", () => {
    expect(faultsOf((plan) => delete portOf(plan, "base", "threads").hole!.thread && (portOf(plan, "base", "threads").hole!.d = 5))).toMatch(/screw#1: this M6 x 20 screw ends in no thread.*1 more like it/);
  });

  it("find a screw in another thread", () => {
    expect(faultsOf((plan) => (portOf(plan, "base", "threads").hole!.thread = "M8"))).toMatch(/ends in a thread M8 of "base#1"/);
  });

  it("find a screw that is too long, and one that is too short", () => {
    const long = (length: number) => faultsOf((plan) => (plan.parts.find(({ id }) => id === "screw")!.stock!.with.length = length));
    expect(long(30)).toMatch(/5\.0 mm too long/);
    expect(long(12)).toMatch(/goes only 2\.0 mm into the thread of "base#1", and needs 6\.0 mm/);
  });

  it("find a screw that ties a moving part down", () => {
    expect(faultsOf((plan) => (plan.joints[0]!.part = "cover"))).toMatch(/it ties "cover#1", which moves with up, to "base#1", which stands still/);
  });

  it("find holes that run into each other, and one that breaks out of the side", () => {
    expect(faultsOf((plan) => (portOf(plan, "cover", "holes").grid!.pitch = [6, 0]))).toMatch(/cover: the holes of ports "holes" and "holes" run into each other/);
    expect(faultsOf((plan) => (portOf(plan, "cover", "holes").grid!.pitch = ["plate - 4", 0]))).toMatch(/breaks out of the part's side/);
    expect(faultsOf((plan) => (portOf(plan, "cover", "holes").grid!.pitch = ["plate - 8", 0]))).toMatch(/leaves only 0\.7 mm to the part's side/);
  });

  it("find a sum that doesn't hold", () => {
    const { faults } = lookOverPlan(smallPlan((plan) => (plan.sums[0]!.atLeast = 60)));
    expect(faults).toMatchObject([{ check: "sums", about: "force", text: expect.stringMatching(/49\.05 N, but must be at least 60/) }]);
  });

  it("find a part that sits on a place that isn't there", () => {
    const { machine, faults } = lookOverPlan(smallPlan((plan) => (plan.parts[1]!.places[0]!.on = "base.side")));
    expect(machine).toBeNull();
    expect(faults[0]!.text).toMatch(/side/);
  });
});
