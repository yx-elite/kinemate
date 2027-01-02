import type { PlanFeature, PlanPart, PlanPort } from "@kinemate/schema";
import { describe, expect, it } from "vitest";
import { machiningOf } from "./machining.ts";
import { partOf, sizesOf } from "./resolve.ts";

type Point = [number, number, number];
const box = (from: Point, to: Point) => ({ shape: "box" as const, from, to });
const round = (d: number, length: number, bore?: number) => ({ shape: "round" as const, at: [0, 0, 0] as Point, axis: "+z" as const, length, d, ...(bore && { bore }) });
const pocket = (from: Point, to: Point, r: number, opens: "+z" | "-z" | "+x" = "+z"): PlanFeature => ({ kind: "pocket", name: "hollow", from, to, opens, r });
const hole = (at: Point, out: PlanPort["out"], is: PlanPort["hole"]): PlanPort => ({ name: "bore", at, out, hole: is });
/** An aluminium block, 100 x 60 x 40, with something in it. */
const look = (more: Partial<PlanPart>) => machiningOf(partOf({ id: "block", name: "Block", kind: "made", does: "Is cut.", material: "EN AW-6082 T6", colour: "aluminium", blocks: [box([0, 0, 0], [100, 60, 40])], places: [], ...more }, sizesOf({ sizes: [], derived: [] })));
const faults = (more: Partial<PlanPart>) => look(more).faults.map(({ text }) => text).join("\n");
const costly = (more: Partial<PlanPart>) => look(more).costly.map(({ text }) => text).join("\n");

describe("can it be machined", () => {
  it("has nothing to say of a plain part, and counts its sides", () => {
    const plain = { features: [pocket([20, 15, 20], [80, 45, 41], 8)], ports: [hole([10, 10, 40], "+z", { d: 9 }), { ...hole([100, 30, 20], "+x", { thread: "M6", depth: 15 }), name: "side" }] };
    expect(look(plain)).toMatchObject({ how: "milled", setups: 2, faults: [], costly: [], unseen: null });
  });

  it("finds a sharp corner, and one too narrow for its depth", () => {
    expect(faults({ features: [pocket([20, 15, 20], [80, 45, 41], 0)] })).toContain('pocket "hollow" has sharp inner corners (r 0), 20 mm deep: a round cutter leaves a radius. Give it an `r` of 3 mm or more, better a third of its depth [Protolabs Network, CNC machining design guide]');
    expect(faults({ features: [pocket([20, 15, 2], [80, 45, 41], 1.5)] })).toContain("is 38 mm deep with corners of r 1.5: a cutter that fits them reaches 30 mm in aluminium (10 x its diameter). Make r 2 or more [Fictiv, CNC machining design guide]");
    // Steel lets a cutter reach half as far.
    expect(faults({ material: "S235JR", features: [pocket([20, 15, 2], [80, 45, 41], 3)] })).toContain("reaches 30 mm in steel (5 x its diameter)");
  });

  it("asks no corner of a slot that is open at its sides", () => {
    expect(look({ features: [pocket([-1, 20, 20], [101, 40, 41], 0)] })).toMatchObject({ faults: [], setups: 1 });
  });

  it("finds thin walls and floors", () => {
    expect(faults({ features: [pocket([0.3, 15, 20], [80, 45, 41], 8)] })).toContain("leaves only 0.3 mm of material beside it, and 0.5 mm is the least in metal");
    expect(faults({ features: [pocket([20, 15, 0.4], [80, 45, 41], 8)] })).toContain("leaves only 0.4 mm of material under it");
    expect(faults({ material: "POM-C", features: [pocket([0.8, 15, 20], [80, 45, 41], 8)] })).toContain("1 mm is the least in plastic");
    expect(costly({ features: [pocket([2, 15, 10], [80, 45, 41], 8)] })).toContain("is 30 mm high and 2 mm thick");
  });

  it("finds a pocket and a hole no tool gets to", () => {
    const arch = [box([0, 0, 0], [100, 60, 10]), box([0, 0, 10], [10, 60, 30]), box([90, 0, 10], [100, 60, 30]), box([0, 0, 30], [100, 60, 40])];
    expect(faults({ blocks: arch, features: [pocket([30, 20, 5], [60, 40, 11], 5)] })).toContain("can't be reached: the part's own material stands in the way of the cutter, which comes in along +z");
    expect(faults({ blocks: arch, ports: [hole([50, 30, 10], "+z", { thread: "M6", depth: 8 })] })).toContain(`the hole at "bore" can't be drilled: the part's own material stands in the way of the drill at (50, 30, 10)`);
    // With a hole for the drill straight above it can.
    expect(faults({ blocks: arch, ports: [hole([50, 30, 10], "+z", { thread: "M6", depth: 8 }), { ...hole([50, 30, 40], "+z", { d: 12 }), name: "way_in" }] })).toBe("");
  });

  it("finds a closed hollow", () => {
    const shell = [box([0, 0, 0], [100, 60, 10]), box([0, 0, 30], [100, 60, 40]), box([0, 0, 10], [100, 10, 30]), box([0, 50, 10], [100, 60, 30]), box([0, 10, 10], [10, 50, 30]), box([90, 10, 10], [100, 50, 30])];
    expect(faults({ blocks: shell })).toMatch(/sharp inner corner|no tool gets to its inner side/);
    expect(faults({ blocks: shell })).toContain("no tool gets to its inner side");
  });

  it("finds a sharp inner corner its blocks leave, and lets a welded part have it", () => {
    const tray = [box([0, 0, 0], [100, 60, 10]), box([0, 0, 10], [10, 60, 40]), box([0, 0, 10], [100, 10, 40])];
    expect(faults({ blocks: tray })).toContain("its blocks leave a hollow with a sharp inner corner at (10, 10, 10)");
    expect(look({ blocks: tray, how: "welded" })).toMatchObject({ how: "welded", faults: [], unseen: null });
    // An angle has an inner edge, and a square cutter makes that one.
    expect(faults({ blocks: tray.slice(0, 2) })).toBe("");
  });

  it("looks at a welded part plate by plate, as each was before", () => {
    const frame = [box([0, 0, 0], [100, 60, 10]), box([0, 0, 10], [10, 60, 30]), box([90, 0, 10], [100, 60, 30]), box([0, 0, 30], [100, 60, 40])];
    const ports = [hole([50, 30, 10], "+z", { thread: "M6", depth: 8 })];
    expect(faults({ blocks: frame, ports })).toContain("can't be drilled");
    expect(look({ blocks: frame, ports, how: "welded" })).toMatchObject({ setups: 4, faults: [] });
    expect(faults({ blocks: frame, ports: [hole([50, 30, 10], "+z", { d: 8, depth: 9.9 })], how: "welded" })).toContain("leaves only 0.1 mm under its floor");
  });

  it("finds holes too deep, too narrow and with no floor left", () => {
    expect(faults({ ports: [hole([0, 30, 20], "-x", { d: 5, depth: 80 })] })).toContain("is 80 mm deep and 5 mm wide: a drill goes 12 x its diameter deep at most, 60 mm [Fictiv, CNC machining design guide]");
    expect(costly({ ports: [hole([0, 30, 20], "-x", { d: 5, depth: 40 })] })).toContain("up to 6 x its diameter is easy");
    expect(faults({ ports: [hole([50, 30, 40], "+z", { d: 0.3, depth: 1 })] })).toContain("0.5 mm is the least");
    expect(faults({ ports: [hole([50, 30, 40], "+z", { d: 8, depth: 39.8 })] })).toContain("leaves only 0.2 mm under its floor");
    expect(costly({ ports: [hole([50, 30, 40], "+z", { thread: "M6", depth: 30 })] })).toContain("more than 3 x its diameter holds no more");
  });

  it("counts the sides, and says when a part is too large", () => {
    const sides: PlanPort[] = [hole([50, 30, 40], "+z", { d: 8, depth: 10 }), hole([50, 30, 0], "-z", { d: 8, depth: 10 }), hole([0, 30, 20], "-x", { d: 8, depth: 10 }), hole([100, 30, 20], "+x", { d: 8, depth: 10 }), hole([50, 0, 20], "-y", { d: 8, depth: 10 })].map((port, k) => ({ ...port, name: `bore_${k}` }));
    expect(look({ ports: sides })).toMatchObject({ setups: 5, faults: [] });
    expect(costly({ ports: sides })).toContain("it has to be clamped from 5 sides, and 4 or fewer are usual [our own limit]");
    expect(faults({ blocks: [box([0, 0, 0], [2500, 60, 40])] })).toContain("larger than a large milling machine takes (2000 x 1000 x 800 mm)");
  });

  it("looks at a round part as one that is turned", () => {
    expect(look({ blocks: [round(40, 60, 20)] })).toMatchObject({ how: "turned", setups: 1, faults: [], costly: [] });
    expect(costly({ blocks: [round(10, 120)] })).toContain("up to 8 x its diameter it stays straight");
    expect(faults({ blocks: [round(20, 30, 19.4)] })).toContain("is 0.3 mm thick, and 0.5 mm is the least");
    expect(look({ blocks: [round(40, 60)], ports: [hole([20, 0, 30], "+x", { d: 6, depth: 10 })] }).setups).toBe(2);
  });

  it("counts the ends a round part is turned from", () => {
    const step = (z: number, d: number, length: number, bore?: number) => ({ ...round(d, length, bore), at: [0, 0, z] as Point });
    const ends = (...blocks: NonNullable<PlanPart["blocks"]>) => look({ blocks }).setups;
    expect(ends(step(0, 40, 20), step(20, 30, 30), step(50, 20, 30))).toBe(1);
    // A collar in the middle, a bearing seat at each end of a bore, and a step at one end with a wider bore at the other.
    expect(ends(step(0, 20, 30), step(30, 50, 10), step(40, 20, 30))).toBe(2);
    expect(ends(step(0, 60, 12, 42), step(12, 60, 30, 36), step(42, 60, 12, 42))).toBe(2);
    expect(ends(step(0, 60, 12, 42), step(12, 60, 30, 36), step(42, 50, 12, 36))).toBe(2);
    const shaft = (...out: ("+z" | "-z")[]) => look({ blocks: [round(40, 60)], ports: out.map((way) => ({ ...hole([0, 0, way === "+z" ? 60 : 0], way, { d: 8, depth: 15 }), name: way === "+z" ? "upper" : "lower" })) }).setups;
    expect([shaft("+z"), shaft("+z", "-z")]).toEqual([1, 2]);
  });

  it("looks at a turned part with a flat block first, or with no round one", () => {
    expect(look({ how: "turned" }).how).toBe("milled");
    expect(look({ how: "turned", blocks: [box([-5, -5, 0], [5, 5, 10]), { ...round(40, 20), at: [0, 0, 10] }] }).how).toBe("turned");
  });

  it("says what it didn't look at, and never passes it", () => {
    expect(look({ material: "NBR 50 Shore A" })).toMatchObject({ how: null, setups: null, unseen: "rubber" });
    expect(look({ build: "A curved outline along the front." }).unseen).toBe("written");
  });
});
