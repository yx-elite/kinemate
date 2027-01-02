import type { MakePlan, PlanFeature, PlanPart } from "@kinemate/schema";
import { smallPlan } from "./plan.test-data.ts";

type Toothed = Omit<Extract<PlanFeature, { kind: "teeth" }>, "kind" | "name" | "at" | "axis"> & Partial<Pick<Extract<PlanFeature, { kind: "teeth" }>, "at" | "axis">>;
const made = { kind: "made" as const, does: "Is there.", material: "C45", colour: "steel" as const };
const toothed = (id: string, teeth: Toothed, places: PlanPart["places"], more: Partial<PlanPart> = {}): PlanPart => ({
  ...made,
  id,
  name: id,
  blocks: [],
  features: [{ kind: "teeth", name: "teeth", at: [0, 0, 0], axis: "+z", ...teeth }],
  ports: [{ name: "foot", at: [0, 0, 0], out: "-z" }],
  places,
  ...more,
});
const base = (spots: [string, [string | number, string | number, string | number], ("+z" | "+y" | "+x")?][]): PlanPart => ({
  ...made,
  id: "base",
  name: "Base",
  blocks: [{ shape: "box", from: [-200, -200, -20], to: [200, 200, 0] }],
  ports: [{ name: "foot", at: [0, 0, -20], out: "-z" }, ...spots.map(([name, at, out = "+z" as const]) => ({ name, at, out }))],
  places: [{ port: "foot", on: "ground" }],
});
const sizes = (values: Record<string, number>): MakePlan["sizes"] => Object.entries(values).map(([name, value]) => ({ name, label: name, value, min: value - 20, max: value + 200, unit: "mm", why: "Given" }));
const turns = (id: string, part: string, follows?: { joint: string; ratio: string | number }): MakePlan["joints"][number] => ({ id, name: id, kind: "turn", part, from: -3600, to: 3600, drive: "hand", ...(follows && { follows }) });
const plan = (name: string, rest: Partial<MakePlan>): MakePlan => ({ ...smallPlan(), name, derived: [], sums: [], cycle: [], ...rest });

/** Two helical gears with profile shifts, at a distance that is right for them. */
export const gearPair = (distance: string | number = 61.6624, ratio: string | number = "-z1 / z2", hand: "left" | "right" = "left"): MakePlan =>
  plan("Gears", {
    sizes: sizes({ z1: 19, z2: 40 }),
    parts: [
      base([["one", [0, 0, 5]], ["two", [distance, 0, 5]]]),
      toothed("pinion", { form: "gear", module: 2, count: "z1", helix: 15, hand: "right", width: 20, shift: 0.3 }, [{ port: "foot", on: "base.one", turn: 11 }]),
      toothed("wheel", { form: "gear", module: 2, count: "z2", helix: 15, hand, width: 18, meshes: "pinion.teeth" }, [{ port: "foot", on: "base.two", gap: 1, turn: 40 }]),
    ],
    joints: [turns("drive", "pinion"), turns("out", "wheel", { joint: "drive", ratio })],
  });

/** A worm with two starts along x, and the wheel it turns. */
export const wormPair = (distance: string | number = "(22.4 + 1.25 * z2) / 2", ratio: string | number = "-2 / z2", high: string | number = 30): MakePlan =>
  plan("Worm", {
    sizes: sizes({ z2: 30 }),
    parts: [
      base([["wheel", [0, 0, 24]], ["worm", [-20, distance, high], "+x"]]),
      toothed("worm", { form: "worm", module: 1.25, count: 2, hand: "left", d: 22.4, width: 40 }, [{ port: "foot", on: "base.worm", turn: 20 }], { blocks: [{ shape: "round", at: [0, 0, -15], axis: "+z", length: 70, d: 12 }] }),
      toothed("wheel", { form: "wheel", count: "z2", width: 12, meshes: "worm.teeth" }, [{ port: "foot", on: "base.wheel" }]),
    ],
    joints: [turns("drive", "worm"), turns("out", "wheel", { joint: "drive", ratio })],
  });

/** A pinion that moves a rack. */
export const rackPair = (distance: string | number = 20, ratio: string | number = "pi * 40 / 360"): MakePlan =>
  plan("Rack", {
    sizes: sizes({ z1: 20 }),
    parts: [
      base([["pinion", [0, 0, 5]], ["rack", [`-pi * 2 * 30 / 2 + 1`, `0 - (${distance}) + 2`, 15], "+x"]]),
      toothed("pinion", { form: "gear", module: 2, count: "z1", width: 20 }, [{ port: "foot", on: "base.pinion" }]),
      toothed("rack", { form: "rack", module: 2, count: 30, width: 18, height: 12, out: "+x", meshes: "pinion.teeth" }, [{ port: "foot", on: "base.rack" }]),
    ],
    joints: [turns("drive", "pinion"), { id: "out", name: "Out", kind: "slide", part: "rack", axis: "+x", from: -40, to: 40, drive: "pinion", follows: { joint: "drive", ratio } }],
  });

/** A ball screw that turns, and the nut it moves. */
export const ballScrew = (beside: string | number = 0, ratio: string | number = "-5 / 360"): MakePlan =>
  plan("Ball screw", {
    sizes: sizes({ stroke: 150 }),
    parts: [
      base([["screw", [0, 0, 20]], ["nut", [beside, 0, 100]]]),
      toothed("screw", { form: "ball_screw", width: 250, meshes: "nut.thread" }, [{ port: "foot", on: "base.screw" }], { blocks: [{ shape: "round", at: [0, 0, -18], axis: "+z", length: 300, d: 12 }] }),
      { id: "nut", name: "Nut", kind: "bought", does: "Runs on the screw.", colour: "steel", stock: { item: "ball_nut", with: { size: "16x5" } }, places: [{ port: "seat", on: "base.nut" }] },
    ],
    joints: [turns("drive", "screw"), { id: "out", name: "Out", kind: "slide", part: "nut", axis: "+z", from: -40, to: "stroke", drive: "screw", follows: { joint: "drive", ratio } }],
  });
