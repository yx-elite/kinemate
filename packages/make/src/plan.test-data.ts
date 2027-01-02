import { type MakePlan, PlayedMotion, placesOf, type PlanPort } from "@kinemate/schema";
import { playedFor } from "./maker.ts";
import { type Matrix, point, SAME, type Vec } from "./matrix.ts";
import { proposalOf } from "./proposal.ts";
import { resolvePlan, type Resolved } from "./resolve.ts";

/** A plate screwed on a base, with a slide that a cylinder's stroke moves: small, and without a fault. */
export function smallPlan(change: (plan: MakePlan) => void = () => {}): MakePlan {
  const plan: MakePlan = {
    name: "Slide",
    purpose: "Moves a plate up.",
    sizes: [
      { name: "plate", label: "Plate width", value: 80, min: 60, max: 120, unit: "mm", why: "Given" },
      { name: "lift", label: "Stroke", value: 50, min: 20, max: 100, unit: "mm", why: "Given" },
    ],
    derived: [{ name: "pitch", label: "Screw pitch", is: "plate - 30", unit: "mm" }],
    parts: [
      {
        id: "base",
        name: "Base",
        kind: "made",
        does: "Carries all.",
        material: "S235JR",
        colour: "steel",
        blocks: [{ shape: "box", from: ["-plate / 2", -40, 0], to: ["plate / 2", 40, 20] }],
        ports: [
          { name: "foot", at: [0, 0, 0], out: "-z" },
          { name: "top", at: [0, 0, 20], out: "+z" },
          { name: "threads", at: [0, 0, 20], out: "+z", grid: { n: [2, 1], pitch: ["pitch", 0] }, hole: { thread: "M6", depth: 15 } },
        ],
        places: [{ port: "foot", on: "ground" }],
      },
      {
        id: "cover",
        name: "Cover",
        kind: "made",
        does: "Is moved.",
        material: "S235JR",
        colour: "steel",
        blocks: [{ shape: "box", from: ["-plate / 2", -40, 0], to: ["plate / 2", 40, 10] }],
        ports: [
          { name: "under", at: [0, 0, 0], out: "-z" },
          { name: "middle", at: [0, 0, 10], out: "+z" },
          { name: "holes", at: [0, 0, 10], out: "+z", grid: { n: [2, 1], pitch: ["pitch", 0] }, hole: { d: 6.6 } },
        ],
        places: [{ port: "under", on: "base.top" }],
      },
      { id: "screw", name: "Screw", kind: "bought", does: "Holds the cover.", colour: "zinc", stock: { item: "socket_screw", with: { thread: "M6", length: 20 } }, places: [{ port: "seat", on: "cover.holes" }] },
      { id: "slide", name: "Slide", kind: "made", does: "Goes up.", material: "S235JR", colour: "steel", blocks: [{ shape: "box", from: [-10, -10, 0], to: [10, 10, 10] }], ports: [{ name: "under", at: [0, 0, 0], out: "-z" }], places: [{ port: "under", on: "cover.middle" }] },
    ],
    joints: [{ id: "up", name: "Up", kind: "slide", part: "slide", axis: "+z", from: 0, to: "lift", drive: "hand" }],
    cycle: [{ id: "rise", joint: "up", to: "lift", time: 2, why: "Up" }],
    sums: [{ id: "force", name: "Force", formula: "F = m · g", is: "5 * 9.81", unit: "N", atLeast: 40, why: "5 kg" }],
    bends: [],
    chains: [],
    tolerances: "ISO 2768-mK",
    notes: [],
  };
  change(plan);
  return plan;
}

/** The plan with every number worked out. Throws what is wrong when it can't be placed. */
export function placed(plan: MakePlan): Resolved {
  const { machine, problems } = resolvePlan(plan);
  if (!machine) throw new Error(problems.map(({ about, text }) => `${about}: ${text}`).join("\n"));
  return machine;
}

/** One port of one part of the plan. */
export function portOf(plan: MakePlan, part: string, port: string): PlanPort {
  return plan.parts.find((one) => one.id === part)!.ports!.find((one) => one.name === port)!;
}

const box = (from: [number, number, number], to: [number, number, number]) => [{ shape: "box" as const, from, to }];
const made = { kind: "made" as const, does: "Is there.", material: "S235JR", colour: "steel" as const };

/** An arm that picks a plate, turns 90 degrees round with it, sets it down and goes home empty. */
export function pickPlan(change: (plan: MakePlan) => void = () => {}): MakePlan {
  const step = { time: 1, why: "As asked" };
  const plan: MakePlan = {
    ...smallPlan(),
    name: "Arm",
    sizes: [{ name: "lift", label: "Lift", value: 50, min: 20, max: 100, unit: "mm", why: "Given" }],
    derived: [],
    sums: [],
    parts: [
      { ...made, id: "base", name: "Base", blocks: box([-200, -200, 0], [200, 200, 20]), ports: [{ name: "foot", at: [0, 0, 0], out: "-z" }, { name: "top", at: [0, 0, 20], out: "+z" }, { name: "first", at: [150, 0, 20], out: "+z" }], places: [{ port: "foot", on: "ground" }] },
      { ...made, id: "column", name: "Column", blocks: box([-20, -20, 0], [20, 20, 100]), ports: [{ name: "foot", at: [0, 0, 0], out: "-z" }, { name: "top", at: [0, 0, 100], out: "+z" }], places: [{ port: "foot", on: "base.top" }] },
      { ...made, id: "head", name: "Head", blocks: box([-15, -15, 0], [15, 15, 20]), ports: [{ name: "foot", at: [0, 0, 0], out: "-z" }, { name: "top", at: [0, 0, 20], out: "+z" }], places: [{ port: "foot", on: "column.top" }] },
      { ...made, id: "arm", name: "Arm", blocks: box([-15, -15, 0], [170, 15, 10]), ports: [{ name: "foot", at: [0, 0, 0], out: "-z" }, { name: "hand", at: [150, 0, 0], out: "-z" }], places: [{ port: "foot", on: "head.top" }] },
      { ...made, id: "pad", name: "Pad", blocks: box([-5, -5, 0], [5, 5, 110]), ports: [{ name: "top", at: [0, 0, 110], out: "+z" }], places: [{ port: "top", on: "arm.hand" }] },
      { ...made, id: "plate", name: "Plate", kind: "product", colour: "product", blocks: box([-30, -20, 0], [30, 20, 10]), ports: [{ name: "foot", at: [0, 0, 0], out: "-z" }, { name: "top", at: [0, 0, 10], out: "+z" }], places: [{ port: "foot", on: "base.first" }] },
      { ...made, id: "label", name: "Label", kind: "product", colour: "product", blocks: box([-5, -5, 0], [5, 5, 1]), ports: [{ name: "foot", at: [0, 0, 0], out: "-z" }], places: [{ port: "foot", on: "plate.top", shift: [15, 10] }] },
    ],
    joints: [
      { id: "lift_z", name: "Lift", kind: "slide", part: "head", from: 0, to: "lift", drive: "hand" },
      { id: "turn_z", name: "Turn", kind: "turn", part: "arm", axis: "+z", from: 0, to: 90, drive: "hand" },
    ],
    cycle: [
      { ...step, id: "take", hold: "plate", by: "pad" },
      { ...step, id: "up", joint: "lift_z", to: "lift", after: "take" },
      { ...step, id: "round", joint: "turn_z", to: 90, after: "up" },
      { ...step, id: "down", joint: "lift_z", to: 0, after: "round" },
      { ...step, id: "let_go", hold: "plate", by: "base", after: "down" },
      { ...step, id: "up_empty", joint: "lift_z", to: "lift", after: "let_go" },
      { ...step, id: "home", joint: "turn_z", to: 0, after: "up_empty" },
      { ...step, id: "rest", joint: "lift_z", to: 0, after: "home" },
    ],
  };
  change(plan);
  return plan;
}

/** How far apart a copy ever stands, in mm, between the check's own sum and the one the Motion page plays. */
export function farthestApart(machine: Resolved): number {
  const motion = proposalOf(machine, (copy) => copy);
  const places = placesOf(PlayedMotion.parse({ ...motion, steps: motion.cycle }));
  const holder = new Map(motion.groups.flatMap((group) => group.parts.map((part) => [part, group.id] as const)));
  const corners: Vec[] = [[0, 0, 0], [500, 0, 0], [0, 500, 500]];
  let worst = 0;
  for (const { at, moves } of playedFor(machine).poses)
    for (const copy of machine.parts.flatMap((part) => part.copies)) {
      const other = places.at(at).get(holder.get(copy.id) ?? "")?.move ?? SAME;
      for (const corner of corners) {
        const a = point(moves[copy.id] ?? SAME, corner);
        const b = point(other as Matrix, corner);
        worst = Math.max(worst, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]));
      }
    }
  return worst;
}

/** A lever with 10 kg at its end, pushed from below by a cylinder that swings: three joints closed by the pin at the rod's end. */
export function leverPlan(change: (plan: MakePlan) => void = () => {}): MakePlan {
  const box = (from: [number, number, number], to: [number, number, number]) => [{ shape: "box" as const, from, to }];
  const plan: MakePlan = {
    ...smallPlan(),
    name: "Lever",
    sizes: [{ name: "near", label: "Pin to pivot", value: 100, min: 60, max: 150, unit: "mm", why: "Given" }],
    derived: [],
    sums: [],
    parts: [
      {
        ...{ id: "frame", name: "Frame", kind: "made", does: "Stands.", colour: "steel", blocks: box([-20, 0, 0], [180, 20, 220]), places: [{ port: "foot", on: "ground" }] },
        ports: [{ name: "foot", at: [0, 0, 0], out: "-z" }, { name: "pivot", at: [0, 0, 200], out: "-y" }, { name: "low", at: ["near", 0, 20], out: "-y" }],
      },
      { id: "lever", name: "Lever", kind: "made", does: "Tips.", colour: "aluminium", blocks: box([-10, -5, -5], [310, 0, 5]), ports: [{ name: "side", at: [0, 0, 0], out: "+y" }, { name: "end", at: [300, 0, 5], out: "+z" }], places: [{ port: "side", on: "frame.pivot" }] },
      { id: "load", name: "Load", kind: "product", does: "Is tipped.", colour: "product", mass: 10, blocks: box([-20, -20, 0], [20, 20, 40]), ports: [{ name: "under", at: [0, 0, 0], out: "-z" }], places: [{ port: "under", on: "lever.end" }] },
      { id: "barrel", name: "Eye", kind: "made", does: "Lets the cylinder swing.", colour: "steel", blocks: box([-10, -20, 0], [10, 0, 27.3]), ports: [{ name: "side", at: [0, 0, 0], out: "+y" }, { name: "top", at: [0, 0, 27.3], out: "+z" }], places: [{ port: "side", on: "frame.low" }] },
      { id: "body", name: "Cylinder", kind: "bought", does: "Pushes.", colour: "aluminium", stock: { item: "compact_cylinder_body", with: { bore: 50, stroke: 100 } }, places: [{ port: "rear", on: "barrel.top" }] },
      { id: "rod", name: "Rod", kind: "bought", does: "Pushes.", colour: "steel", stock: { item: "compact_cylinder_rod", with: { bore: 50, stroke: 100 } }, places: [{ port: "seat", on: "body.rod" }] },
    ],
    joints: [
      { id: "tip", name: "Tip", kind: "turn", part: "lever", axis: "-y", from: 0, to: 45, drive: "body" },
      { id: "swing", name: "Cylinder swings", kind: "turn", part: "barrel", axis: "-y", from: -90, to: 90, drive: "moved by the pin" },
      { id: "way", name: "Rod", kind: "slide", part: "rod", from: 0, to: 100, drive: "body", pin: { port: "tip", to: "lever" } },
    ],
    cycle: [{ id: "up", joint: "tip", to: 45, time: 1, why: "Up" }, { id: "down", joint: "tip", to: 0, time: 1, after: "up", why: "Down" }],
  };
  change(plan);
  return plan;
}
