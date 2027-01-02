import type { MakePlan, PlanPart, PlanScrews } from "@kinemate/schema";
import { describe, expect, it } from "vitest";
import { lookOverPlan } from "./look-over.ts";
import { made } from "./made.test-data.ts";
import { NO_PLAN } from "./plan-change.ts";
import { resolvePlan } from "./resolve.ts";

/** A mount on a base, and a slide on the mount, so that its place matters. */
const plan = (pins: (Partial<PlanScrews> & { id: string })[], { mount = {}, size = [120, 80, 15], deep = 25, ...more }: { mount?: Partial<PlanPart>; size?: [number, number, number]; deep?: number } & Partial<MakePlan> = {}): MakePlan => ({
  ...NO_PLAN,
  parts: [made("base", [200, 160, deep], "ground"), made("mount", size, "base.top", mount), made("slide", [40, 40, 10], "mount.top")],
  joints: [{ id: "slides", name: "Slide", kind: "slide", part: "slide", axis: "+x", from: 0, to: 20, drive: "by hand" }],
  screws: [{ id: "mount_screws", thread: "M6", through: "mount", into: "base", n: 4 }, ...pins.map((one) => ({ through: "mount", into: "base", ...one }))],
  ...more,
});
const resolved = (of: MakePlan) => {
  const { machine, problems } = resolvePlan(of);
  if (!machine) throw new Error(problems.map(({ text }) => text).join("\n"));
  const ports = (id: string, name: RegExp) => machine.parts.find((part) => part.id === id)!.ports.filter((port) => name.test(port.name));
  return { machine, ports, pins: machine.parts.filter(({ stock }) => /pin$/.test(stock?.item ?? "")) };
};
const wrong = (of: MakePlan) => resolvePlan(of).problems.map(({ text }) => text).join("\n");
const placed = (of: MakePlan) => lookOverPlan(of).faults.filter(({ check }) => check === "pins");

describe("dowel pins", () => {
  it("places a part with one pin in a round hole and one in a slot that points at it", () => {
    const { ports, pins } = resolved(plan([{ id: "pins", pin: 8 }]));
    const [round, slot] = ports("mount", /^pins/);
    expect(round).toMatchObject({ hole: { d: 8, depth: null }, fit: { zone: "F7" }, datum: { letter: "B" }, controls: [{ kind: "perpendicularity", to: ["A"] }] });
    expect(slot).toMatchObject({ hole: { d: 8, long: 2 }, fit: { zone: "F8" }, controls: [{ kind: "position", to: ["A", "B"] }] });
    // The slot runs along the line of the two, so their distance is free.
    const way = [0, 1, 2].map((k) => slot!.at[k]! - round!.at[k]!);
    const apart = Math.hypot(...way);
    expect(Math.abs(way.reduce((sum, x, k) => sum + x * slot!.along[k]!, 0))).toBeCloseTo(apart, 6);
    expect(apart).toBeGreaterThan(60);
    // Both stand tight in the base, at the same places.
    const [tight] = ports("base", /^pins/);
    expect(tight).toMatchObject({ fit: { zone: "H7" }, hole: { d: 8, depth: null }, controls: [{ kind: "position", to: ["A"] }] });
    expect(tight!.spots).toHaveLength(2);
    expect(pins.map(({ name, copies }) => [name, copies.length])).toEqual([["Dowel pin 8 m6 x 32", 2]]);
  });

  it("takes a flattened pin in a round hole when told to", () => {
    const { ports, pins } = resolved(plan([{ id: "pins", pin: 8, second: "diamond" }]));
    const [both] = ports("mount", /^pins/);
    expect(both).toMatchObject({ fit: { d: 8, zone: "H7" } });
    expect(both!.spots).toHaveLength(2);
    expect(both!.hole!.long).toBeUndefined();
    expect(pins.map(({ stock, copies }) => [stock!.item, stock!.sizes.d, copies.length])).toEqual([["locating_pin", 8, 1], ["locating_pin", 8, 1]]);
    expect(wrong(plan([{ id: "pins", pin: 5, second: "diamond" }]))).toContain("there is no flattened pin of 5 mm");
  });

  it("gives a pin in a blind hole a thread to pull it out by", () => {
    const { ports, pins } = resolved(plan([{ id: "pins", pin: 8 }], { deep: 60 }));
    expect(ports("base", /^pins/)[0]!.hole!.depth).toBeGreaterThan(8);
    expect(pins[0]!.name).toMatch(/thread/i);
    expect(wrong(plan([{ id: "pins", pin: 4 }], { deep: 60 }))).toContain("could not be taken out");
  });

  it("says what has no room and what makes no sense", () => {
    expect(wrong(plan([{ id: "pins", pin: 8 }], { size: [120, 80, 5] }))).toContain("a pin of 8 mm needs 8 mm in each part");
    expect(wrong(plan([{ id: "pins", pin: 8, n: 3 }]))).toMatch(/two/);
  });
});

describe("the check of places", () => {
  it("asks for pins where a part's place matters, and is content with them", () => {
    expect(placed(plan([])).map(({ about, text }) => [about, text.includes('{ id: "mount_pins", pin: 6, through: "mount", into: "base" }')])).toEqual([["mount", true]]);
    expect(placed(plan([{ id: "pins", pin: 6 }]))).toEqual([]);
  });

  it("sees a spigot in a bore of the other part, and a seat that runs loose", () => {
    const fit = (zone: string) => ({ d: 30, zone, why: "It sits there." });
    /** The mount is round under its plate, and the base has a hole for that. */
    const spigot = (zone: string): MakePlan => {
      const of = plan([]);
      const [base, mount, slide] = of.parts as [PlanPart, PlanPart, PlanPart];
      return {
        ...of,
        parts: [
          { ...base, ports: [...base.ports!, { name: "bore", at: [0, 0, 25], out: "+z", fit: fit("H7"), hole: { d: 30, depth: 10 } }] },
          { ...mount, blocks: [...mount.blocks!, { shape: "round", at: [0, 0, 0], axis: "-z", length: 8, d: 30 }], ports: [...mount.ports!, { name: "spigot", at: [0, 0, -8], out: "-z", fit: fit(zone) }] },
          slide,
        ],
      };
    };
    expect(placed(spigot("g6"))).toEqual([]);
    const alone = (zone: string): MakePlan => {
      const of = spigot(zone);
      return { ...of, parts: [of.parts[0]!, { ...of.parts[1]!, ports: of.parts[1]!.ports!.map((port) => (port.name === "spigot" ? { ...port, name: "seat", at: [0, 0, 15], out: "+z", fit: { ...fit(zone), d: 20 } } : port)) }], joints: [] };
    };
    expect(placed(alone("h9"))).toEqual([]);
    expect(placed(alone("g6"))).toHaveLength(1);
  });

  it("asks nothing of a part that only stands there", () => {
    const still = plan([]);
    expect(placed({ ...still, parts: still.parts.slice(0, 2), joints: [] })).toEqual([]);
  });

  it("takes it as chosen when the plan says why", () => {
    expect(placed(plan([], { choices: [{ id: "by_eye", rule: "place", parts: ["mount", "base"], why: "It is set by eye on the line." }] }))).toEqual([]);
  });

  it("says when a part is placed twice, or only half", () => {
    expect(placed(plan([{ id: "pins", pin: 6 }, { id: "more", pin: 6 }]))[0]!.text).toContain("twice");
    expect(placed(plan([{ id: "pins", pin: 6, n: 1 }]))[0]!.text).toContain("one pin alone");
  });
});
