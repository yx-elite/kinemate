import type { MakePlan, PlanPart } from "@kinemate/schema";
import { describe, expect, it } from "vitest";
import { NO_PLAN } from "./plan-change.ts";
import { planFaults } from "./plan-faults.ts";
import { entriesOf } from "./catalogue.ts";
import { resolvePlan } from "./resolve.ts";
import { slotFault } from "./slot-fit.ts";
import { stockPart } from "./stock.ts";
import { workOutSums } from "./sums.ts";

const bought = (id: string, item: string, chosen: Record<string, string | number>, places: PlanPart["places"]): PlanPart => ({ id, name: id, kind: "bought", does: "Is there.", colour: "aluminium", stock: { item, with: chosen }, places });
const profile = (id: string, chosen: Record<string, string | number>, places: PlanPart["places"]) => bought(id, "profile", { size: "40x40", ...chosen }, places);
const post = (chosen: Record<string, string | number> = {}) => profile("post", { length: 400, ...chosen }, [{ port: "start", on: "ground" }]);
const beam = (chosen: Record<string, string | number> = {}, more: Partial<PlanPart["places"][number]> = {}) => profile("beam", { length: 300, ...chosen }, [{ port: "start", on: "post.right", ...more }]);
const corner = { id: "corner", bracket: "gusset", through: "beam", into: "post" } as const;
const plan = (parts: PlanPart[], more: Partial<MakePlan> = {}): MakePlan => ({ ...NO_PLAN, parts, ...more });
const ready = (of: MakePlan) => {
  const { machine, problems } = resolvePlan(of);
  if (!machine) throw new Error(problems.map(({ about, text }) => `${about}: ${text}`).join("\n"));
  return machine;
};
const counted = (of: MakePlan) => ready(of).parts.filter(({ id }) => /^(gusset|slot_nut|hammer_bolt|flange_nut|socket_screw|washer|spring_washer)/.test(id)).map(({ id, copies }) => [id, copies.length]);
const faults = (of: MakePlan) => planFaults(ready(of)).map(({ about, text }) => `${about}: ${text}`);
const nut = (chosen: Record<string, string | number>, more: Partial<PlanPart["places"][number]> = {}) => bought("nut", "slot_nut", { type: "half_round", for: "40", thread: "M6", ...chosen }, [{ port: "face", on: "post.right", ...more }]);

describe("two profiles that meet", () => {
  it("get a gusset in both corners, each on two hammer head bolts with flanged nuts, and nothing to find fault with", () => {
    const of = plan([post(), beam()], { screws: [corner] });
    expect(counted(of)).toEqual([["gusset_40x40", 2], ["hammer_bolt", 4], ["flange_nut_m8", 4]]);
    expect(faults(of)).toEqual([]);
  });

  it("hold them with screws and slot nuts when asked", () => {
    const of = plan([post(), beam()], { screws: [{ ...corner, slot: "nut" }] });
    expect(counted(of)).toEqual([["gusset_40x40", 2], ["socket_screw_m8_20", 4], ["washer_m8", 4], ["spring_washer_m8", 4], ["slot_nut_half_round_40_m8", 4]]);
    expect(faults(of)).toEqual([]);
  });

  it("take the small gusset with M6 for 30 mm, and the nut of each profile where the two differ", () => {
    expect(counted(plan([post({ size: "30x30" }), beam({ size: "30x30" })], { screws: [corner] }))).toEqual([["gusset_28x35", 2], ["socket_screw_m6_14", 4], ["washer_m6", 4], ["spring_washer_m6", 4], ["slot_nut_half_round_30_m6", 4]]);
    const mixed = plan([post(), beam({ size: "30x30" })], { screws: [corner] });
    expect(counted(mixed)).toEqual([["gusset_28x35", 2], ["socket_screw_m6_16", 2], ["washer_m6", 4], ["spring_washer_m6", 4], ["slot_nut_half_round_40_m6", 2], ["socket_screw_m6_14", 2], ["slot_nut_half_round_30_m6", 2]]);
    expect(faults(mixed)).toEqual([]);
  });

  it("leave out a corner over the end of a profile or behind another part, and say so", () => {
    const high = resolvePlan(plan([post(), beam({}, { shift: [180, 0] })], { screws: [corner] })).machine!;
    expect(high.parts.find(({ id }) => id === "gusset_40x40")!.copies).toHaveLength(1);
    expect(high.fastened[0]!.text).toContain("1 had no room, since a leg of 40 mm stands over the end");
    const block: PlanPart = { id: "box", name: "box", kind: "made", does: "Is in the way.", material: "POM-C", colour: "plastic", blocks: [{ shape: "box", from: [-20, -20, 0], to: [20, 20, 60] }], ports: [{ name: "under", at: [0, 0, 0], out: "-z" }], places: [{ port: "under", on: "post.right", shift: [45, 0] }] };
    expect(ready(plan([post(), beam(), block], { screws: [corner] })).fastened[0]!.text).toContain('"box" stands in the way');
  });

  it("have to meet, and to be profiles", () => {
    expect(resolvePlan(plan([post(), beam({}, { gap: 5 })], { screws: [corner] })).problems[0]!.text).toContain("don't meet");
    expect(resolvePlan(plan([post(), bought("beam", "shaft", { d: 20, length: 100 }, [{ port: "bottom", on: "post.right" }])], { screws: [corner] })).problems[0]!.text).toContain("joins two aluminium profiles");
  });
});

describe("a plate on a profile", () => {
  const plate = (wide: number, tall: number): PlanPart => ({ id: "plate", name: "plate", kind: "made", does: "Is there.", material: "EN AW-6082 T6", colour: "aluminium", blocks: [{ shape: "box", from: [-tall / 2, -wide / 2, 0], to: [tall / 2, wide / 2, 10] }], ports: [{ name: "under", at: [0, 0, 0], out: "-z" }], places: [{ port: "under", on: "post.right" }] });
  it("gets its screws over the slots, with nuts in them", () => {
    const one = plan([post(), plate(40, 120)], { screws: [{ id: "s", thread: "M6", through: "plate", into: "post", n: 2 }] });
    expect(counted(one)).toEqual([["socket_screw_m6_14", 2], ["slot_nut_half_round_40_m6", 2]]);
    expect(faults(one)).toEqual([]);
    /** The same plate, as thick as asked, with its screws. */
    const held = (thick: number, slot?: "bolt" | "nut") => {
      const thin = plate(40, 120);
      return plan([post(), { ...thin, blocks: [{ ...thin.blocks![0]!, to: [60, 20, thick] } as never] }], { screws: [{ id: "s", thread: "M8", through: "plate", into: "post", n: 2, slot }] });
    };
    for (const of of [held(5, "bolt"), held(4)]) {
      expect(counted(of)).toEqual([["hammer_bolt", 2], ["flange_nut_m8", 2]]);
      expect(faults(of)).toEqual([]);
    }
    // No bolt is long enough for a thick one.
    expect(counted(held(10, "bolt")).map(([id]) => id)).toContain("slot_nut_half_round_40_m8");
    expect(ready(held(10, "bolt")).fastened[0]!.text).toContain("holds 6.3 mm at most");
    const two = plan([post({ size: "40x80" }), plate(80, 120)], { screws: [{ id: "s", thread: "M8", through: "plate", into: "post", n: 4 }] });
    expect(ready(two).parts.find(({ id }) => id === "plate")!.ports.at(-1)!.pattern).toMatchObject({ kind: "grid", pitch: expect.arrayContaining([40]) });
    expect(faults(two)).toEqual([]);
  });
  it("is told when a screw would miss the slot, or has no nut of its size", () => {
    expect(resolvePlan(plan([post(), plate(40, 120)], { screws: [{ id: "s", thread: "M6", through: "plate", into: "post", spots: [[0, 5]] }] })).problems[0]!.text).toContain("5 mm beside the slot");
    expect(resolvePlan(plan([post(), plate(40, 120)], { screws: [{ id: "s", thread: "M10", through: "plate", into: "post", n: 2 }] })).problems[0]!.text).toContain("comes with M4, M5, M6, M8, not M10");
  });
});

describe("what lies in a slot", () => {
  it("fits every profile it is made for, and no other", () => {
    const part = (item: string, chosen: Record<string, string>) => ({ stock: { item, ...stockPart(item, chosen) } }) as never;
    const into = (code: string) => entriesOf("profile").find((one) => one.code === code)!;
    for (const one of entriesOf("profile")) {
      const { code } = one;
      const cell = code === "PS3030-8" ? "30" : "40";
      for (const type of ["half_round", "rhombus", "spring"]) expect([code, type, slotFault(part("slot_nut", { type, for: cell, thread: "M6" }), one)]).toEqual([code, type, null]);
      for (const item of ["interior_bracket", "profile_fastener"]) expect([code, item, slotFault(part(item, { for: cell }), one)]).toEqual([code, item, null]);
      for (const type of ["half_round", "rhombus", "spring"]) expect(slotFault(part("slot_nut", { type, for: cell === "30" ? "40" : "30", thread: "M6" }), one)).not.toBeNull();
    }
    expect(slotFault(part("hammer_bolt", {}), into("PS4040L-8"))).toBeNull();
    expect(slotFault(part("hammer_bolt", {}), into("PS3030-8"))).toContain("mm");
    expect(slotFault(part("gusset", { size: "43x42" }), into("PS4040-8"))).toBe("it is made for slots of 10 mm, and PS4040-8 has slots of 8 mm");
    expect(slotFault(part("angle_bracket", {}), into("PS4040-8"))).toContain("slots of 10 mm");
  });

  it("is told when it lies beside the slot, across it, in another nut, or out of the end", () => {
    const at = (...parts: PlanPart[]) => faults(plan([post(), ...parts])).filter((text) => text.startsWith("nut")).join("\n");
    expect(at(nut({}))).toBe("");
    expect(at(nut({}, { shift: [0, 3] }))).toContain("3 mm beside the middle of the slot");
    expect(at(nut({}, { turn: 90 }))).toContain("across the slots");
    expect(at(nut({}, { shift: [190, 0] }))).toContain("stands out of the end");
    expect(at(nut({ for: "30" }))).toContain("wide");
    expect(at({ ...nut({}), places: [{ port: "face", on: "post.right" }, { port: "face", on: "post.right", shift: [16, 0] }] })).toContain("in the same slot");
  });
});

describe("the load on a profile", () => {
  const loaded = (chosen: Record<string, string | number>, force: number, bends = true) => {
    const of = plan([post(chosen)], { bends: bends ? [{ part: "post", name: "Post", held: "one end", length: 400, force, section: { profile: "post", push: "x" }, atMost: 1 }] : [] });
    return workOutSums(of, ready(of));
  };
  it("is held by the standard type and refused for the light one, with the maker's sections", () => {
    // f = F·L³ / 3·E·I: 300 N bend 9.9 cm⁴ by 0.92 mm, and 7.56 cm⁴ by 1.21 mm.
    expect(loaded({}, 300).problems).toEqual([]);
    expect(loaded({}, 300).sums[0]).toMatchObject({ value: expect.closeTo(0.924, 2), formula: expect.stringContaining("9.9 cm⁴ of PS4040-8") });
    expect(loaded({ type: "light" }, 300).problems).toMatchObject([{ about: "post", text: expect.stringMatching(/bends is 1\.209 mm, but must be at most 1\. Take the standard type/) }]);
  });
  it("must be named for a light one", () => {
    expect(loaded({ type: "light" }, 0, false).problems).toMatchObject([{ about: "post", open: true, text: expect.stringContaining("light type") }]);
    expect(loaded({}, 0, false).problems).toEqual([]);
  });
  it("is names of a real type only", () => {
    expect(() => stockPart("profile", { size: "30x30", type: "light", length: 100 })).toThrow("comes only as standard");
    expect(stockPart("profile", { size: "40x40", type: "light", length: 500 }).name).toBe("Profile PS4040L-8 light x 500");
  });
});
