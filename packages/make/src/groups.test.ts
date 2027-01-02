import type { MakePlan, PlanGroup } from "@kinemate/schema";
import { describe, expect, it } from "vitest";
import { drawn, groupList, screwGroups, withGroups } from "./groups.ts";
import { lookOverPlan } from "./look-over.ts";
import { NO_PLAN, stepOf, withStep } from "./plan-change.ts";
import { SMALL } from "./small.ts";
import type { Resolved } from "./resolve.ts";

const group = (of: PlanGroup["group"], chosen: PlanGroup["with"] = {}, more: Partial<PlanGroup> = {}): PlanGroup => ({ id: "unit", group: of, on: "ground", with: chosen, ...more });
const screwsIn = (machine: Resolved) => machine.parts.filter(({ stock }) => SMALL.has(stock?.item ?? "")).flatMap(({ copies }) => copies).length;
/** A plan with one group that moves once there and back. */
function moving(entry: PlanGroup): MakePlan {
  const plan = withGroups(NO_PLAN, [entry], true);
  const { id, to } = plan.joints[0]!;
  return { ...plan, cycle: [{ id: "there", joint: id, to, time: 2, why: "Test." }, { id: "back", joint: id, to: 0, time: 2, after: "there", why: "Test." }] };
}

describe("ready groups", () => {
  it.each<[PlanGroup["group"], PlanGroup["with"]]>([
    ["guided_lift", {}],
    ["guided_lift", { stroke: 50, table_w: 160, table_d: 160, shaft: 12 }],
    ["guided_lift", { stroke: 400, bore: 50, shaft: 20, high: 800, table_w: 600, rod_gap: 300, off: 150 }],
    ["guided_lift", { stroke: 100, bore: 63, shaft: 25 }],
    ["guided_lift", { stroke: 200, bore: 40 }],
    ["rotary_base", {}],
    ["rotary_base", { size: 25, table_d: 100 }],
    ["rotary_base", { size: 50, table_d: 500, table_t: 20 }],
    ["guided_push", {}],
    ["guided_push", { bore: 20, stroke: 30 }],
    ["guided_push", { bore: 63, stroke: 200, plate_w: 300, plate_h: 120, lift: 20 }],
    ["clamp", {}],
    ["clamp", { bore: 40, open: 120, stroke: 60, jaw_h: 60 }],
    ["clamp", { bore: 50, jaw_w: 200 }],
    ["clamp", { bore: 63, high: 100 }],
  ])("%s %o passes every check of a plan, with all its screws", (of, chosen) => {
    const { machine, faults } = lookOverPlan(moving(group(of, chosen)));
    expect(faults).toEqual([]);
    expect(screwsIn(machine!)).toBeGreaterThan(5);
  });

  it("gives what moves the idea's name, and leaves its joint alone", () => {
    const joint = { id: "lifts", name: "Lift", kind: "slide" as const, part: "table", axis: "+z" as const, from: 0, to: "lift", drive: "cylinder" };
    const plan: MakePlan = { ...NO_PLAN, sizes: [{ name: "lift", label: "Lift", value: 120, min: 50, max: 200, unit: "mm", why: "The words." }], joints: [joint] };
    const { plan: next, faults } = drawn(plan, { groups: [group("guided_lift", { stroke: "lift" }, { moves: "table" })] }, false);
    expect(faults).toEqual([]);
    expect(next.joints).toEqual([{ ...joint, drive: "unit_cylinder: air cylinder" }]);
    expect(next.parts.some(({ id }) => id === "table")).toBe(true);
    expect(next.derived.find(({ name }) => name === "unit_stroke")).toMatchObject({ is: "lift" });
    expect(drawn(plan, { groups: [group("rotary_base", {}, { moves: "table" })] }, false).faults[0]!.text).toContain("as a slide");
  });

  it("keeps the screws of a layout for its details", () => {
    const layout = withGroups(NO_PLAN, [group("clamp")], false);
    expect(layout.screws ?? []).toEqual([]);
    const details = screwGroups(layout);
    expect(details.screws!.length).toBeGreaterThan(4);
    expect(screwGroups(details)).toBe(details);
    expect(withStep(NO_PLAN, stepOf(NO_PLAN, details))).toEqual(details);
  });

  it("changes one number of a group that is there, and screws it to what it stands on", () => {
    const base = { id: "base", name: "Base", kind: "made" as const, does: "Stands.", colour: "frame" as const, blocks: [{ shape: "box" as const, from: [-200, -150, 0] as [number, number, number], to: [200, 150, 20] as [number, number, number] }], ports: [{ name: "floor", at: [0, 0, 0] as [number, number, number], out: "-z" as const }, { name: "top", at: [0, 0, 20] as [number, number, number], out: "+z" as const }], places: [{ port: "floor", on: "ground" }] };
    const first = drawn(NO_PLAN, { parts: [base], groups: [] }, true).plan;
    const stood = drawn(first, { groups: [group("rotary_base", { size: 25 }, { on: "base.top" })] }, true).plan;
    const { machine, faults } = lookOverPlan(stood);
    expect(faults).toEqual([]);
    expect(machine!.fastened.find(({ id }) => id === "unit_s_foot")!.text).toContain("4 x M6");
    for (const of of ["guided_lift", "clamp", "guided_push"] as const) {
      const other = lookOverPlan(drawn(first, { groups: [group(of, of === "guided_lift" ? { table_w: 200 } : {}, { on: "base.top", turn: 90 })] }, true).plan);
      expect(other.faults).toEqual([]);
      expect(other.machine!.fastened.map(({ id }) => id)).toEqual(expect.arrayContaining(["unit_p_foot", "unit_s_foot"]));
    }
    const wider = drawn(stood, { groups: [{ id: "unit", with: { table_d: 300 } } as never] }, true).plan;
    expect([wider.sizes.find(({ name }) => name === "unit_table_d")!.value, wider.groups![0]!.with.size]).toEqual([300, 25]);
  });

  it("says what it can't write", () => {
    const why = (chosen: PlanGroup["with"]) => drawn(NO_PLAN, { groups: [group("clamp", chosen)] }, true).faults.map(({ text }) => text).join();
    expect(why({ bore: 30 })).toBe('"bore" of clamp is one of 32, 40, 50, 63, not 30');
    expect(why({ stroke: 900 })).toBe('"stroke" of clamp goes from 5 to 200, not 900');
    expect(why({ colour: "red" })).toContain('clamp has no "colour"');
    expect(groupList()).toContain("clamp: ");
  });
});
