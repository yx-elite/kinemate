import { type MakePlan } from "@kinemate/schema";
import { describe, expect, it } from "vitest";
import { direction, type Vec } from "./matrix.ts";
import { lookOverPlan } from "./look-over.ts";
import { resolvePlan } from "./resolve.ts";
import { workOutSums } from "./sums.ts";

/** A cylinder that stands on a plate and pushes another one up, with a screw somewhere so that it is no layout. `wall`: how far a wall stands from the side with the air connections. */
function pusher({ bore = 32, time = 1, wall, choices = [] }: { bore?: number; time?: number; wall?: number; choices?: MakePlan["choices"] } = {}): MakePlan {
  const plate = (id: string, blocks: MakePlan["parts"][number]["blocks"], ports: MakePlan["parts"][number]["ports"], places: MakePlan["parts"][number]["places"]): MakePlan["parts"][number] => ({ id, name: id, kind: "made", does: id, colour: "steel", material: "S235JR", blocks, ports, places });
  return {
    ...{ name: "Pusher", purpose: "Pushes.", sizes: [{ name: "stroke", label: "Stroke", value: 100, min: 50, max: 200, unit: "mm", why: "Asked" }], derived: [] },
    parts: [
      plate("base", [{ shape: "box", from: [-100, -100, 0], to: [200, 100, 15] }], [{ name: "floor", at: [0, 0, 0], out: "-z" }, { name: "top", at: [0, 0, 15], out: "+z", hole: { d: 46, depth: 6 } }, { name: "wall", at: [wall ?? 190, 0, 15], out: "+z" }], [{ port: "floor", on: "ground" }]),
      { id: "cylinder", name: "Cylinder", kind: "bought", does: "Pushes", colour: "aluminium", stock: { item: "cylinder_body", with: { bore, stroke: "stroke" } }, places: [{ port: "rear", on: "base.top" }] },
      { id: "rod", name: "Rod", kind: "bought", does: "Pushes", colour: "steel", stock: { item: "cylinder_rod", with: { bore, stroke: "stroke" } }, places: [{ port: "seat", on: "cylinder.rod" }] },
      ...(wall === undefined ? [] : [plate("wall", [{ shape: "box", from: [0, -100, 0], to: [10, 100, 330] }], [{ name: "foot", at: [0, 0, 0], out: "-z" }], [{ port: "foot", on: "base.wall" }])]),
    ],
    screws: [{ id: "base_screws", thread: "M6", through: "base", into: "cylinder" }],
    choices,
    joints: [{ id: "lifts", name: "Lifts", part: "rod", kind: "slide", from: 0, to: "stroke", drive: "cylinder" }],
    cycle: [{ id: "up", joint: "lifts", to: "stroke", time, why: "Up" }],
    ...{ sums: [], bends: [], chains: [], tolerances: "ISO 2768-mK", notes: [] },
  } as MakePlan;
}
const fittingsOf = (plan: MakePlan) => {
  const { machine, problems } = resolvePlan(plan);
  expect(problems).toEqual([]);
  const ways = machine!.parts.filter(({ stock }) => stock?.item === "air_fitting").flatMap(({ copies }) => copies.map(({ place }) => direction(place, [1, 0, 0] as Vec)));
  return { machine: machine!, ways, codes: machine!.aired.map(({ part }) => String(machine!.parts.find(({ id }) => id === part)!.stock!.sizes.code)) };
};
const faultsOf = (plan: MakePlan) => lookOverPlan(plan).faults.filter(({ check }) => check === "air").map(({ text }) => text);

describe("the fittings in the air connections of a drive", () => {
  it("puts a flow control valve in each, with the tube away from what moves", () => {
    const { machine, ways, codes } = fittingsOf(pusher());
    expect(codes).toEqual(["GRLA-1/8-QS-6-D (193144)", "GRLA-1/8-QS-6-D (193144)"]);
    expect(ways[0]).toEqual(ways[1]);
    expect(ways[0]![2]).toBeLessThanOrEqual(0);
    expect(machine.alsoBuy).toEqual([{ what: "valve", n: 1 }, { what: "regulator", n: 1 }, { what: "tube", n: 1, tube: 6, code: "PUN-H-6X1-BL" }]);
  });

  it("takes a wider tube for a cylinder that needs more air, and says when none lets enough through", () => {
    // 32² π/4 mm² x 250 mm/s x 7 bar, and half as much again: 127 l/min at 0.4 s, 211 at 0.24 s.
    expect(fittingsOf(pusher({ time: 0.4 })).codes[0]).toContain("QS-6");
    expect(fittingsOf(pusher({ time: 0.24 })).codes[0]).toContain("QS-8");
    const quick = pusher({ time: 0.1 });
    const { sums, problems } = workOutSums(quick, fittingsOf(quick).machine);
    expect(sums.find(({ id }) => id === "air_cylinder")).toMatchObject({ value: 215, ok: false });
    expect(problems.some(({ text }) => text.includes("give it more time"))).toBe(true);
  });

  it("turns the tube from a wall, takes a lower fitting beside a near one, and says so when nothing fits", () => {
    expect(faultsOf(pusher({ wall: 60 }))).toEqual([]);
    expect(fittingsOf(pusher({ wall: 48 })).machine.aired.map(({ form }) => form)).toEqual(["elbow", "elbow"]);
    expect(faultsOf(pusher({ wall: 30 }))[0]).toMatch(/no room for a fitting.*"wall#1" is in the way/);
  });

  it("takes what was chosen with a reason, for one connection or all", () => {
    const { machine } = fittingsOf(pusher({ choices: [{ id: "open", rule: "fitting", parts: ["cylinder"], port: "front", use: "silencer", why: "Only pushes: a spring brings it back" }] }));
    expect(machine.aired.map(({ port, form }) => [port, form])).toEqual([["front", "silencer"], ["rear", "flow_control"]]);
    expect(fittingsOf(pusher({ choices: [{ id: "wide", rule: "fitting", size: 8, why: "One tube size for all machines here" }] })).codes[0]).toContain("QS-8");
    expect(resolvePlan(pusher({ choices: [{ id: "no", rule: "fitting", parts: ["base"], why: "x" }] })).problems[0]!.text).toContain("no air connection");
  });

  it("leaves a layout alone", () => {
    expect(resolvePlan({ ...pusher(), screws: undefined }).machine!.aired).toEqual([]);
  });
});
