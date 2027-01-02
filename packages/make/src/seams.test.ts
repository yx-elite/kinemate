import type { MakePlan, PlanPart } from "@kinemate/schema";
import { describe, expect, it } from "vitest";
import { lookOverPlan } from "./look-over.ts";
import { smallPlan } from "./plan.test-data.ts";
import { type Feature, resolvePlan, type Resolved } from "./resolve.ts";

const part = (plan: MakePlan, id: string) => plan.parts.find((one) => one.id === id)!;
const machineOf = (change?: (plan: MakePlan) => void) => {
  const { machine, problems } = resolvePlan(smallPlan(change));
  expect(problems).toEqual([]);
  return machine!;
};
const edgesOf = (machine: Resolved, id: string) => machine.parts.find((one) => one.id === id)!.features.find((one): one is Extract<Feature, { kind: "edges" }> => one.kind === "edges")!;
const uneven = (change: (plan: MakePlan) => void) => lookOverPlan(smallPlan(change)).faults.filter(({ check }) => check === "flush").map(({ text }) => text);
const coverFrom = (x: number) => (plan: MakePlan) => void (part(plan, "cover").blocks = [{ shape: "box", from: [x, -40, 0], to: ["plate / 2", 40, 10] }]);

describe("plates that meet", () => {
  it("keeps the edges in a joint sharp on both, and breaks every other one as wide on both", () => {
    const machine = machineOf();
    expect(edgesOf(machine, "base")).toMatchObject({ style: "chamfer", width: 1, grooves: [] });
    expect(edgesOf(machine, "cover")).toMatchObject({ style: "chamfer", width: 1 });
    // The four upper edges of the base, and the four lower ones of the cover.
    expect(edgesOf(machine, "base").sharp.every((edge) => edge.every((end) => end[2] === 20))).toBe(true);
    expect(edgesOf(machine, "cover").sharp.every((edge) => edge.every((end) => end[2] === 0))).toBe(true);
    expect([edgesOf(machine, "base").sharp.length, edgesOf(machine, "cover").sharp.length]).toEqual([4, 4]);
    expect(machine.seams.filter(({ off }) => off === 0)).toHaveLength(4);
  });

  it("takes the smaller width where a thick plate and a thin one run on as one", () => {
    const thick = machineOf((plan) => void (part(plan, "base").blocks = [{ shape: "box", from: ["-plate / 2", -40, -30], to: ["plate / 2", 40, 20] }]));
    expect(edgesOf(thick, "base").width).toBe(1);
    const alone = machineOf((plan) => {
      part(plan, "base").blocks = [{ shape: "box", from: [-90, -90, -30], to: [90, 90, 20] }];
    });
    expect(edgesOf(alone, "base").width).toBe(2);
    expect(alone.seams).toEqual([]);
  });

  it("leaves the edges alone of what moves on the other", () => {
    // The slide stands on the cover at rest, and a joint moves it.
    expect(edgesOf(machineOf(), "slide").sharp).toEqual([]);
  });

  it("names a face that is almost in line, with the size that mends it", () => {
    const [text, ...more] = uneven(coverFrom(-39.5));
    expect(more).toEqual([]);
    expect(text).toContain('"base" (Base) stands 0.5 mm out past "cover" (Cover) on the -x side, where their outer faces meet: almost in line. Give both the same place or size, off by exactly those 0.5 mm now, or let one stand back by 2 mm or more');
    expect(uneven(coverFrom(-36))).toEqual([]);
  });

  it("lets a step and a groove pass that were chosen with a reason", () => {
    const why = "A line one sees on purpose";
    expect(uneven((plan) => (coverFrom(-39.5)(plan), void (plan.choices = [{ id: "line", rule: "step", parts: ["base", "cover"], why }])))).toEqual([]);
    // One about another part says nothing of this joint.
    expect(uneven((plan) => (coverFrom(-39.5)(plan), void (plan.choices = [{ id: "line", rule: "step", parts: ["base", "slide"], why }])))).toHaveLength(1);
    const grooved = machineOf((plan) => void (plan.choices = [{ id: "line", rule: "groove", parts: ["base", "cover"], size: 1.5, why }]));
    for (const id of ["base", "cover"]) expect(edgesOf(grooved, id)).toMatchObject({ sharp: [], grooves: [1, 2, 3, 4].map(() => ({ width: 1.5 })) });
    const round = machineOf((plan) => void (plan.choices = [{ id: "soft", rule: "round_edges", size: 2, why }]));
    expect(edgesOf(round, "cover")).toMatchObject({ style: "round", width: 2 });
  });

  it("finds corners that differ where one line runs over both", () => {
    const corners = (r: number): PlanPart["features"] => [{ kind: "corners", axis: "z", r }];
    expect(uneven((plan) => void (part(plan, "base").features = corners(10)))).toEqual([expect.stringContaining('The corner of "cover" (Cover) (r 0) runs on into that of "base" (Base) (r 10), and the two differ')]);
    expect(uneven((plan) => void (part(plan, "base").features = part(plan, "cover").features = corners(10)))).toEqual([]);
  });

  it("goes on into the corners of a pocket for a square part, and not for a round one or one with room", () => {
    const seat = (gap: number) => (plan: MakePlan) => {
      part(plan, "cover").features = [{ kind: "pocket", name: "seat", from: [-10 - gap, -10 - gap, 6], to: [10 + gap, 10 + gap, 11], opens: "+z", r: 4 }];
      part(plan, "slide").places = [{ port: "under", on: "cover.middle", gap: -4 }];
    };
    const reliefOf = (machine: Resolved) => machine.parts.find(({ id }) => id === "cover")!.features.flatMap((one) => (one.kind === "pocket" ? (one.relief ?? []) : []));
    expect(reliefOf(machineOf(seat(0.1)))).toHaveLength(4);
    expect(reliefOf(machineOf(seat(2)))).toEqual([]);
    const round = machineOf((plan) => (seat(0.1)(plan), void (part(plan, "slide").blocks = [{ shape: "round", at: [0, 0, 0], axis: "+z", length: 10, d: 20 }])));
    expect(reliefOf(round)).toEqual([]);
    const sameCorners = machineOf((plan) => (seat(0.1)(plan), void (part(plan, "slide").features = [{ kind: "corners", axis: "z", r: 4 }])));
    expect(reliefOf(sameCorners)).toEqual([]);
  });
});
