import { type Resolved, resolvePlan } from "@kinemate/make";
import type { MakePlan } from "@kinemate/schema";
import { describe, expect, it } from "vitest";
import { bareOf, brokenIn, realValue, same, sized, swappedIn, withSizes } from "./sizes-live";

const round = (name: string, at: [string | number, string | number, string | number], out = "+z") => ({ name, at, out });
/** A plate on legs of a list, a block on it, and two screws that hold the block. */
const plan = {
  name: "Stand",
  purpose: "For the test",
  sizes: [
    { name: "wide", label: "Plate width", value: 200, min: 100, max: 400, unit: "mm", why: "" },
    { name: "high", label: "Block height", value: 20, min: 10, max: 30, unit: "mm", why: "" },
    { name: "stroke", label: "Stroke", value: 50, min: 20, max: 100, unit: "mm", why: "" },
  ],
  derived: [],
  parts: [
    { id: "plate", name: "Plate", kind: "made", does: "", colour: "steel", how: "milled", blocks: [{ shape: "box", from: ["-wide / 2", -50, 0], to: ["wide / 2", 50, 10] }], ports: [round("foot", [0, 0, 0], "-z"), round("top", ["wide / 2 - 30", 0, 10]), round("wall", [10, 0, 10])], places: [{ port: "foot", on: "ground" }] },
    { id: "block", name: "Block", kind: "made", does: "", colour: "steel", how: "milled", blocks: [{ shape: "box", from: [-20, -20, 0], to: [20, 20, 20] }], ports: [round("base", [0, 0, 0], "-z")], places: [{ port: "base", on: "plate.top" }] },
    { id: "post", name: "Post", kind: "made", does: "", colour: "steel", how: "milled", blocks: [{ shape: "box", from: [-10, -10, 0], to: [10, 10, "high"] }], ports: [round("base", [0, 0, 0], "-z")], places: [{ port: "base", on: "plate.wall" }] },
    { id: "cylinder", name: "Cylinder", kind: "bought", does: "", colour: "aluminium", stock: { item: "guided_cylinder_body", with: { bore: 25, stroke: "stroke" } }, places: [{ port: "rear", on: "ground" }] },
  ],
  joints: [],
  cycle: [],
  sums: [],
  bends: [],
  chains: [],
  tolerances: "",
  notes: [],
} as unknown as MakePlan;
const placed = (values: Record<string, number> = {}) => {
  const { machine, problems } = resolvePlan(bareOf(withSizes(plan, values)));
  expect(problems).toEqual([]);
  return machine!;
};
const part = (machine: Resolved, id: string) => machine.parts.find((one) => one.id === id)!;

describe("a size that is pulled", () => {
  it("draws only the parts it shapes anew, and moves those that follow", () => {
    const was = placed();
    const { machine, reshaped } = sized(was, was, placed({ wide: 240 }));
    expect([...reshaped]).toEqual(["plate"]);
    expect(part(machine, "post")).toBe(part(was, "post"));
    expect(part(machine, "block").blocks).toBe(part(was, "block").blocks);
    expect(part(machine, "block").copies[0]!.place[3]).toBe(part(was, "block").copies[0]!.place[3] + 20);
  });

  it("takes the screws along with what they sit on", () => {
    const bare = placed();
    const on = part(bare, "block").copies[0]!;
    const screw = { ...part(bare, "post"), id: "screw", name: "Screw", copies: [{ ...on, id: "screw#1", part: "screw", on: on.id }, { ...on, id: "screw#2", part: "screw", on: part(bare, "post").copies[0]!.id }] };
    const { machine, reshaped } = sized({ ...bare, parts: [...bare.parts, screw] }, bare, placed({ wide: 240 }));
    const [first, second] = part(machine, "screw").copies;
    expect(first!.place[3]).toBe(on.place[3] + 20);
    expect(second).toBe(screw.copies[1]);
    expect(reshaped.has("screw")).toBe(false);
  });

  it("goes on to the next one that can be bought, and never past its limits", () => {
    expect(realValue(plan, "wide", 231)).toBe(231);
    expect(realValue(plan, "stroke", 50)).toBe(50);
    expect(realValue(plan, "stroke", 53)).toBe(80);
    const short = { ...plan, sizes: plan.sizes.map((size) => (size.name === "stroke" ? { ...size, max: 70 } : size)) };
    expect(realValue(short, "stroke", 53)).toBe(50);
    expect(swappedIn(placed(), placed({ stroke: 80 })).map(({ now }) => now)).toEqual([part(placed({ stroke: 80 }), "cylinder").name]);
  });

  it("says what stands in what now, and nothing of what did before", () => {
    const was = placed({ wide: 150 });
    expect(brokenIn(was, placed({ wide: 160 }))).toEqual([]);
    expect(brokenIn(was, placed({ wide: 100 }))).toEqual(expect.arrayContaining([{ kind: "clash", about: "block", copies: ["block#1", "post#1"], a: "Block", b: "Post" }]));
  });

  it("knows when two things say the same", () => {
    expect(same({ a: [1, { b: 2 }] }, { a: [1, { b: 2 }] })).toBe(true);
    expect(same({ a: [1, 2] }, { a: [1] })).toBe(false);
    expect(same({ a: 1 }, { b: 1 })).toBe(false);
  });
});
