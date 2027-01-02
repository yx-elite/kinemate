import { type MakePlan, type PlanPart, PlanScrews } from "@kinemate/schema";
import { describe, expect, it } from "vitest";
import { made } from "./made.test-data.ts";
import { NO_PLAN } from "./plan-change.ts";
import { planFaults } from "./plan-faults.ts";
import { resolvePlan, resolveSoFar } from "./resolve.ts";

/** A plate on a base, and what holds it. */
const plan = (screws: Partial<PlanScrews>, base: [number, number, number] = [200, 160, 25], cover: [number, number, number] = [120, 80, 15], ...more: PlanPart[]): MakePlan => ({
  ...NO_PLAN,
  parts: [made("base", base, "ground"), made("cover", cover, "base.top"), ...more],
  screws: [{ id: "cover_screws", through: "cover", into: "base", ...screws }],
});
const holds = (of: MakePlan) => {
  const { machine, problems } = resolvePlan(of);
  if (!machine) throw new Error(problems.map(({ about, text }) => `${about}: ${text}`).join("\n"));
  return { machine, faults: planFaults(machine), hole: (part: string, port = "cover_screws") => machine.parts.find(({ id }) => id === part)!.ports.find(({ name }) => name === port)!, screws: machine.parts.filter(({ stock }) => stock) };
};
const wrong = (of: MakePlan) => resolvePlan(of).problems.map(({ text }) => text).join("\n");

describe("screws from a few words", () => {
  it("sets four screws out, with their holes, counterbores and length", () => {
    const { faults, hole, screws } = holds(plan({ thread: "M6", n: 4 }));
    expect(faults).toEqual([]);
    expect(screws.map(({ name, copies }) => [name, copies.length])).toEqual([["Socket head screw M6 x 20", 4]]);
    expect(hole("cover")).toMatchObject({ hole: { d: 6.6, depth: null, head: { d: 11, depth: 6.5 } }, pattern: { kind: "grid", n: [2, 2], pitch: [105, 65] }, at: [0, 0, 15], out: [0, 0, 1] });
    // 20 mm less the 8.5 mm under the head: 11.5 mm of thread, and two turns to spare.
    expect(hole("base")).toMatchObject({ hole: { thread: "M6", d: 5, depth: 14, head: null }, at: [0, 0, 25], out: [0, 0, 1] });
  });


  it("goes right through a thin plate, and never comes out behind it", () => {
    const { faults, hole, screws } = holds(plan({ thread: "M5", n: 4 }, [200, 160, 10]));
    expect(hole("base").hole).toMatchObject({ thread: "M5", depth: null });
    expect(faults).toEqual([]);
    expect(Number(screws[0]!.stock!.sizes.length)).toBe(15 + 10);
  });

  it("says when a part is too thin for the thread, and takes a nut when told to", () => {
    expect(wrong(plan({ thread: "M8", n: 4 }, [200, 160, 6]))).toContain('"base" is only 6 mm thick there, and M8 needs 12 mm of thread');
    const { faults, screws } = holds({ ...plan({ thread: "M8", n: 4, nut: true }, [200, 160, 6]), parts: plan({}, [200, 160, 6]).parts.map((part) => (part.id === "base" ? { ...part, places: [{ port: "under", on: "ground", gap: 60 }] } : part)) });
    expect(screws.map(({ name, copies }) => [name, copies.length])).toEqual([["Socket head screw M8 x 30", 4], ["Hexagon nut M8", 4], ["Washer M8", 4], ["Spring washer M8", 4]]);
    expect(faults).toEqual([]);
  });

  it("says when the face is too small, and which part covers the heads later", () => {
    expect(wrong(plan({ thread: "M10", n: 4 }, undefined, [30, 30, 20]))).toContain("4 x M10 find no room on the face the two share, 30 x 30 mm, too small for them");
    const lid = made("lid", [120, 80, 10], "cover.top", { places: [{ port: "under", on: "cover.top", gap: 12 }] });
    expect(holds(plan({ thread: "M6", n: 4 }, undefined, undefined, lid)).machine.fastened[0]!.text).toContain('They go in before "lid", which covers them');
    // The part itself over its own heads: no order helps.
    const roofed = made("cover", [120, 80, 15], "base.top", { blocks: [{ shape: "box", from: [-60, -40, 0], to: [60, 40, 15] }, { shape: "box", from: [-5, -40, 15], to: [5, 40, 30] }, { shape: "box", from: [-60, -40, 30], to: [60, 40, 40] }] });
    expect(wrong({ ...plan({ thread: "M6", n: 4 }), parts: [made("base", [200, 160, 25], "ground"), roofed] })).toContain("find no room");
  });

  it("keeps clear of a post that stands on the plate", () => {
    const post = made("post", [60, 60, 200], "cover.top");
    const { hole } = holds(plan({ thread: "M6", n: 4 }, undefined, undefined, post));
    for (const [x] of hole("cover").spots) expect(Math.abs(x)).toBeGreaterThan(30 + 5.5);
  });

  it("finds the threads of a bought part by itself, and refuses another thread", () => {
    const drive = { ...made("drive", [1, 1, 1], "base.top"), kind: "bought" as const, blocks: undefined, ports: undefined, stock: { item: "rotary_drive_body", with: { torque: 15 } }, places: [{ port: "base", on: "base.top" }] };
    const parts = [made("base", [200, 200, 12], "ground", { places: [{ port: "under", on: "ground", gap: 100 }] }), drive];
    const of = (thread: PlanScrews["thread"]): MakePlan => ({ ...NO_PLAN, parts, screws: [{ id: "drive_screws", thread, through: "base", into: "drive" }] });
    const needed = /threads (M\d+) there, not M3/.exec(wrong(of("M3")))![1] as PlanScrews["thread"];
    const { faults, screws, hole } = holds(of(needed));
    expect(faults).toEqual([]);
    expect(screws.find(({ stock }) => stock!.item === "socket_screw")!.copies).toHaveLength(4);
    expect(hole("base", "drive_screws").out).toEqual([0, 0, -1]);
  });

  it("says how much air is between two parts, or that one stands in the other", () => {
    const at = (gap: number): MakePlan => ({ ...plan({ thread: "M6", n: 4 }), parts: [made("base", [200, 160, 25], "ground"), made("cover", [120, 80, 15], "base.top", { places: [{ port: "under", on: "base.top", gap }] })] });
    expect(wrong(at(0.4))).toContain('there are 0.4 mm of air between "cover" and "base"');
    expect(wrong(at(-3))).toContain('"cover" stands 3 mm in "base"');
  });

  it("waits while the plan grows and one of the two parts isn't there", () => {
    const { machine, open, faults } = resolveSoFar({ ...plan({ thread: "M6", n: 4 }), parts: [made("base", [200, 160, 25], "ground")] });
    expect(machine!.parts.map(({ id }) => id)).toEqual(["base"]);
    expect([open.map(({ about }) => about), faults]).toEqual([["cover_screws"], []]);
  });

  it("finds the one thread in the end of a rod", () => {
    const rod: PlanPart = { id: "rod", name: "rod", kind: "bought", does: "Guides.", colour: "steel", stock: { item: "shaft", with: { d: 16, length: 100, thread: "M8" } }, places: [{ port: "top", on: "cover.under" }] };
    const cover = made("cover", [120, 80, 20], "base.top");
    const { faults, screws } = holds({ ...plan({ id: "rod_screw", thread: "M8", through: "cover", into: "rod" }), parts: [made("base", [200, 160, 25], "ground"), { ...cover, places: [{ port: "under", on: "base.top", gap: 100 }] }, rod] });
    expect(screws.filter(({ id }) => id !== "rod").map(({ id, copies }) => [id, copies.length])).toEqual([["socket_screw_m8_25", 1]]);
    expect(faults).toEqual([]);
  });

  it("takes holes that a made part has already, and drills no second one over them", () => {
    const base = made("base", [200, 160, 25], "ground");
    const holes = { name: "threads", at: [0, 0, 25] as [number, number, number], out: "+z" as const, grid: { n: [2, 1] as [number, number], pitch: [60, 10] as [number, number] }, hole: { thread: "M6", depth: 15 } };
    const { machine, faults } = holds({ ...plan({ thread: "M6", into: "base.threads" }), parts: [{ ...base, ports: [...base.ports!, holes] }, made("cover", [120, 80, 15], "base.top")] });
    expect(machine.parts.find(({ id }) => id === "base")!.ports.filter(({ hole }) => hole).map(({ name }) => name)).toEqual(["threads"]);
    expect(faults).toEqual([]);
  });
});

describe("the head of a screw, and what lies under it", () => {
  const thin: [number, number, number] = [120, 80, 8];
  const counted = (of: MakePlan) => holds(of).screws.map(({ name, copies }) => `${copies.length} x ${name}`);
  /** How high over the cover's top each fastener starts, in its own order. */
  const heights = (of: MakePlan, top: number) => holds(of).screws.map(({ copies }) => Number((copies[0]!.place[11]! - top).toFixed(2)));

  it("goes into a thick plate with no washer, and stands on a flat and a spring washer on a thin one", () => {
    expect(counted(plan({ thread: "M6", n: 4 }))).toEqual(["4 x Socket head screw M6 x 20"]);
    const stands = plan({ thread: "M6", n: 4 }, undefined, thin);
    // 8 mm of plate, 1.6 and 1.6 mm of washers and 9 mm of thread in aluminium: 20.2, so 25.
    expect(counted(stands)).toEqual(["4 x Socket head screw M6 x 25", "4 x Washer M6", "4 x Spring washer M6"]);
    expect(heights(stands, 33)).toEqual([3.2, 0, 1.6]);
    expect(holds(stands).hole("cover").hole!.head).toBeNull();
    expect(holds(stands).faults).toEqual([]);
    expect(holds(stands).machine.fastened[0]!).toMatchObject({ head: "socket", part: "socket_screw_m6_25", text: expect.stringContaining("heads on a flat and a spring washer") });
  });

  it.each([["button", "Button head screw"], ["hexagon", "Hexagon head screw"]] as const)("keeps a %s head on the face with both washers, also on a thick plate", (head, name) => {
    const of = plan({ thread: "M6", n: 4, head });
    expect(counted(of)).toEqual([`4 x ${name} M6 x 30`, "4 x Washer M6", "4 x Spring washer M6"]);
    expect([holds(of).hole("cover").hole!.head, holds(of).faults]).toEqual([null, []]);
  });

  it("sinks a countersunk head flush, with a 90 degree sink, no washer, and its length from the face", () => {
    const of = plan({ thread: "M6", n: 4, head: "countersunk" }, undefined, thin);
    expect(counted(of)).toEqual(["4 x Countersunk screw M6 x 20"]);
    expect(holds(of).hole("cover").hole).toMatchObject({ d: 6.6, head: { d: 13.71, depth: 3.555, angle: 90 } });
    // As much wider as the sink is than the head, the head lies deeper.
    expect(heights(of, 33)[0]).toBeCloseTo(-0.13, 1);
    expect(holds(of).faults).toEqual([]);
  });

  it("refuses a countersunk head that is deeper than the plate, and says what fits", () => {
    expect(wrong(plan({ thread: "M6", n: 4, head: "countersunk" }, undefined, [120, 80, 3]))).toContain('a countersunk head of M6 is 3.9 mm deep, and "cover" is 3 mm thick there: take M4 or smaller, a plate of 4 mm or more, or a button head');
  });

  it("puts both washers under a nut too, and none under the sunk head of the same screw", () => {
    const over = (of: MakePlan): MakePlan => ({ ...of, parts: of.parts.map((part) => (part.id === "base" ? { ...part, places: [{ port: "under", on: "ground", gap: 60 }] } : part)) });
    // 15 - 6.5 + 8 mm of plates, 3.2 of washers, 5.2 of nut and two turns: 26.9.
    expect(counted(over(plan({ thread: "M6", n: 4, nut: true }, [200, 160, 8])))).toEqual(["4 x Socket head screw M6 x 30", "4 x Hexagon nut M6", "4 x Washer M6", "4 x Spring washer M6"]);
    const both = holds(over(plan({ thread: "M6", n: 4, nut: true }, [200, 160, 8], thin)));
    expect(both.screws.map(({ copies }) => copies.length)).toEqual([4, 8, 8, 4]);
    expect(both.faults).toEqual([]);
  });

  it("refuses a place where a washer hangs over the edge, stands on a step or has no room for a spanner", () => {
    const at = (x: number, more: Partial<PlanScrews> = {}, cover = thin) => plan({ thread: "M6", spots: [[x, 0]], ...more }, undefined, cover);
    expect(holds(at(52)).faults).toEqual([]);
    expect(wrong(at(55.5))).toContain('no room on "cover" for the head of M6 and its washer, 12 mm wide, at (55.5, 0, 33) of the machine: the face ends there');
    const wall = made("cover", thin, "base.top", { blocks: [{ shape: "box", from: [-60, -40, 0], to: [60, 40, 8] }, { shape: "box", from: [30, -40, 0], to: [40, 40, 60] }] });
    const beside = (x: number, head?: "hexagon") => ({ ...at(x, { ...(head && { head }) }), parts: [made("base", [200, 160, 25], "ground"), wall] });
    expect(wrong(beside(25))).toContain("its own material stands beside it");
    expect(holds(beside(22)).faults).toEqual([]);
    expect(wrong(beside(22, "hexagon"))).toContain('a spanner finds no room. Move it, take head: "socket"');
  });

  it("gives a bought part's own sunk holes no washers and no other head", () => {
    const rail: PlanPart = { id: "rail", name: "rail", kind: "bought", does: "Guides.", colour: "steel", stock: { item: "rail", with: { size: 15, length: 160 } }, places: [{ port: "foot", on: "base.top" }] };
    const of = (more: Partial<PlanScrews> = {}): MakePlan => ({ ...NO_PLAN, parts: [made("base", [200, 160, 25], "ground"), rail], screws: [{ id: "s", thread: "M4", through: "rail.holes", into: "base", ...more }] });
    expect(counted(of()).filter((name) => /screw|Washer/.test(name))).toHaveLength(1);
    expect(wrong(of({ head: "hexagon" }))).toContain('the holes of "rail" are sunk for socket heads');
    expect(wrong(of({ head: "countersunk" }))).toContain("have no 90 degree sink");
  });

  it("presses set screws through a collar on the shaft in it, one or two at a right angle", () => {
    const shaft: PlanPart = { ...made("shaft", [1, 1, 1], "ground"), blocks: [{ shape: "round", at: [0, 0, 0], axis: "+z", length: 100, d: 16 }], ports: [{ name: "under", at: [0, 0, 0], out: "-z" }, { name: "step", at: [0, 0, 40], out: "+z" }] };
    const collar = (d: number): PlanPart => ({ ...made("collar", [1, 1, 1], "shaft.step"), material: "C45", how: "turned", blocks: [{ shape: "round", at: [0, 0, 0], axis: "+z", length: 14, d, bore: 16 }], ports: [{ name: "under", at: [0, 0, 0], out: "-z" }, { name: "side", at: [d / 2, 0, 7], out: "+x" }] });
    const of = (d: number, more: Partial<PlanScrews> = {}): MakePlan => ({ ...NO_PLAN, parts: [shaft, collar(d)], screws: [{ id: "grip", press: true, thread: "M6", through: "collar.side", into: "shaft", ...more }] });
    const two = holds(of(32, { n: 2 }));
    expect(two.screws.map(({ name, copies }) => [name, copies.length])).toEqual([["Set screw M6 x 8", 2]]);
    expect([two.hole("collar", "grip").out, two.hole("collar", "grip_b").out]).toEqual([[1, 0, 0], expect.arrayContaining([0, 0])]);
    expect(two.hole("collar", "grip").hole).toMatchObject({ thread: "M6", depth: 8 });
    expect(two.faults).toEqual([]);
    expect(two.machine.fastened[0]!.text).toBe("2 x set screw M6 x 8 through collar, pressing on shaft, two at a right angle");
    expect(wrong(of(24))).toContain('the wall of "collar" is 4 mm thick there, and a set screw M6 needs 6 mm of thread: make it thicker, or take M4');
    expect(wrong(of(32, { through: "collar" }))).toContain("name the port on the outside");
  });

  it("still opens a plan from before, where a head was only sunk or on top", () => {
    const old = { id: "cover_screws", thread: "M6", through: "cover", into: "base", n: 4 };
    for (const head of ["on top", "sunk"]) expect(PlanScrews.parse({ ...old, head }).head).toBe("socket");
    expect(() => PlanScrews.parse({ ...old, head: "round" })).toThrow();
    expect(PlanScrews.parse(old).head).toBeUndefined();
  });
});
