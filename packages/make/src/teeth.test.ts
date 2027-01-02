import type { MakePlan } from "@kinemate/schema";
import { describe, expect, it } from "vitest";
import { lookOverPlan } from "./look-over.ts";
import { ballScrew, gearPair, rackPair, wormPair } from "./teeth.test-data.ts";

const told = (plan: MakePlan) => lookOverPlan(plan).faults.map(({ text }) => text).join("\n");
const teeth = (plan: MakePlan, part: string) => lookOverPlan(plan).machine!.parts.find(({ id }) => id === part)!.features.find((one) => one.kind === "teeth")!;
const changed = (plan: MakePlan, part: string, teeth: object): MakePlan => ({ ...plan, parts: plan.parts.map((one) => (one.id === part ? { ...one, features: one.features!.map((feature) => ({ ...feature, ...teeth })) } : one)) });

describe("teeth in mesh", () => {
  it("takes gears, a worm with its wheel, a rack and a ball screw that are right", () => {
    for (const plan of [gearPair(), wormPair(), rackPair(), ballScrew()]) expect(told(plan), plan.name).toBe("");
  });

  it("finds a wrong distance, and names the right one", () => {
    expect(told(gearPair(61.0818))).toContain("61.6624 is right");
    expect(told(wormPair(30.2))).toContain("29.95 is right");
    expect(told(rackPair(20.5))).toContain("20 is right");
    expect(told(ballScrew(0.3))).toContain("0 is right");
  });

  it("finds a joint that turns the wrong way or by the wrong ratio", () => {
    expect(told(gearPair(undefined, "z1 / z2"))).toContain('"out" must follow "drive" with a ratio of -0.475, and not 0.475');
    expect(told(wormPair(undefined, "2 / z2"))).toContain("-0.0667");
    expect(told(rackPair(undefined, "-pi * 40 / 360"))).toContain("0.3491");
    expect(told(ballScrew(undefined, "5 / 360"))).toContain("-0.0139");
    expect(told({ ...gearPair(), joints: gearPair().joints.slice(0, 1) })).toContain('give "wheel" a joint');
  });

  it("finds teeth that can't mesh", () => {
    expect(told(gearPair(undefined, undefined, "right"))).toContain("hands opposite");
    expect(told(changed(gearPair(), "wheel", { module: 2.5 }))).toContain("modules must be the same");
    expect(told(wormPair(undefined, undefined, 32))).toContain("2 mm beside it");
    expect(told(changed(rackPair(), "rack", { meshes: undefined }))).toContain("nothing is in mesh");
  });

  it("finds teeth no shop can cut, and a bore that leaves nothing under them", () => {
    expect(told(changed(gearPair(), "pinion", { module: 2.1 }))).toContain("no cutter");
    expect(told(changed(gearPair(), "pinion", { shift: 1.2 }))).toContain("come to a point");
    const thin = gearPair();
    thin.parts.find(({ id }) => id === "pinion")!.ports!.push({ name: "bore", at: [0, 0, 0], out: "-z", hole: { d: 32 } });
    expect(told(thin)).toContain("mm under them");
  });

  it("gives a wheel its worm's hand, lead angle and a blank that closes round it", () => {
    const wheel = teeth(wormPair(), "wheel") as Extract<ReturnType<typeof teeth>, { kind: "teeth" }>;
    expect(wheel).toMatchObject({ module: 1.25, d: 37.5, tip: 41.25, worm: { count: 2, d: 22.4, hand: -1 } });
    expect(wheel.helix).toBeCloseTo(-Math.atan((1.25 * 2) / 22.4) * (180 / Math.PI), 6);
  });
});
