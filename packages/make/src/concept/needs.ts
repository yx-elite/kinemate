import type { MakeNeed, Measure } from "@kinemate/schema";
import type { JointValues } from "../linked.ts";
import { type Matrix, point, SAME, times, type Vec } from "../matrix.ts";
import { cycleOf, jointsAt, moments } from "../pose.ts";
import { type Box, boxOfBoxes, placedBox, type Resolved } from "../resolve.ts";
import type { Mechanism } from "./mechanism.ts";
import { type Play, posesOf } from "./stand.ts";
import { movedSolid, rangeOf, solidsOf } from "./solids.ts";

/** What the programs measured, and null for what the mechanism has nothing to measure by. */
export type Measured = Partial<Record<Measure, number>>;

/** One moment of a cycle, of a sketch or of the real machine: where the product is, how its joints stand, and the room all of it takes. */
export type Moment = { product: Matrix | null; turned: number; room: Box };

/** What the moments of a cycle come to. `kg` is the product's mass, and `middle` its middle as drawn. */
export function measuredOn(moments: readonly Moment[], seconds: number, kg: number, middle: Vec | null): Measured {
  const room = boxOfBoxes(moments.map((one) => one.room));
  const ways = middle ? moments.flatMap(({ product }) => (product ? [point(product, middle)] : [])) : [];
  const start = ways[0];
  const most = (way: (spot: Vec) => number) => Math.max(0, ...ways.map(way));
  return {
    ...(kg > 0 && { load: kg }),
    ...(start && { lift: most((spot) => spot[2] - start[2]), carry: most((spot) => Math.hypot(spot[0] - start[0], spot[1] - start[1])) }),
    turn: Math.max(0, ...moments.map(({ turned }) => turned)),
    cycle_time: seconds,
    ...{ width: room.to[0] - room.from[0], depth: room.to[1] - room.from[1], height: room.to[2] - Math.min(0, room.from[2]) },
  };
}

/** How far the turns went that carry something, in degrees: the one that went the most. */
export const turnedBy = (joints: readonly { id: string; kind: string }[], values: JointValues) => Math.max(0, ...joints.map(({ id, kind }) => (kind === "turn" ? Math.abs(values[id] ?? 0) : 0)));

/** What a sketch says of itself over its cycle. */
export function measuredOf(mechanism: Mechanism, play: Play): Measured {
  const product = mechanism.bodies.find(({ kind }) => kind === "product");
  const shapes = mechanism.bodies.map((body) => ({ id: body.id, solids: solidsOf(body) }));
  const looks = play.seconds > 0 ? 60 : 0;
  const driven = mechanism.joints.filter(({ drive }) => drive);
  const moments = Array.from({ length: looks + 1 }, (_, k): Moment => {
    const stand = play.at(looks ? (play.seconds * k) / looks : 0);
    const poses = posesOf(mechanism, stand);
    return { product: product ? poses.get(product.id)! : null, turned: turnedBy(driven, stand.values), room: boxOfBoxes(shapes.map(({ id, solids }) => rangeOf(solids.map((solid) => movedSolid(poses.get(id)!, solid))))) };
  });
  const box = product && rangeOf(solidsOf(product));
  return measuredOn(moments, play.seconds, mechanism.bodies.reduce((sum, { kind, kg }) => sum + (kind === "product" ? kg : 0), 0), box ? middle(box) : null);
}

/** A requirement with what a program found: kept or not, or that nothing checks it. */
export type NeedFound = { need: MakeNeed; found: number | null; ok: boolean | null };
/** How near a measured number must be to one that is asked for exactly: a hundredth of it. */
const NEAR = 0.01;
export function checkNeeds(needs: readonly MakeNeed[], measured: Measured): NeedFound[] {
  return needs.map((need) => {
    const found = need.measure ? (measured[need.measure] ?? null) : null;
    if (found === null || typeof need.value !== "number") return { need, found: null, ok: null };
    const off = Math.abs(need.value) * NEAR + 1e-6;
    const ok = need.is === "least" ? found >= need.value - off : need.is === "most" ? found <= need.value + off : Math.abs(found - need.value) <= off;
    return { need, found, ok };
  });
}

/** The same of a machine from its plan, over its own cycle. */
export function measuredMachine(machine: Resolved): Measured {
  const cycle = cycleOf(machine);
  const all = machine.parts.flatMap((part) => part.copies.map((copy) => ({ copy, box: part.box })));
  const held = machine.parts.find(({ kind }) => kind === "product");
  const [product] = held?.copies ?? [];
  const driven = machine.joints.filter(({ id }) => machine.steps.some(({ joint }) => joint === id));
  const list = moments(machine).map((at): Moment => {
    const moves = cycle.at(at);
    return { product: product ? (moves[product.id] ?? SAME) : null, turned: turnedBy(driven, jointsAt(machine, at)), room: boxOfBoxes(all.map(({ copy, box }) => placedBox(box, moves[copy.id] ? times(moves[copy.id]!, copy.place) : copy.place))) };
  });
  const box = product && placedBox(held!.box, product.place);
  return measuredOn(list, machine.seconds, (held?.mass ?? 0) * (held?.copies.length ?? 0), box ? middle(box) : null);
}
const middle = ({ from, to }: Box) => [0, 1, 2].map((k) => (from[k]! + to[k]!) / 2) as Vec;

/** The requirements a program measured and found not kept, in words for Kinora and the engineer. */
export const needFaults = (found: readonly NeedFound[]): { about: string; text: string }[] =>
  found.flatMap(({ need, found, ok }) => (ok === false ? [{ about: need.id, text: `"${need.label}" must be ${limit(need)}${need.value} ${need.unit}, and the programs measured ${Number(found!.toPrecision(3))}` }] : []));

const limit = ({ is }: MakeNeed) => (is === "least" ? "at least " : is === "most" ? "at most " : "");
/** What the machine must do, as Kinora reads it. */
export const needWords = (needs: readonly MakeNeed[]) => ["What the machine must do:", ...needs.map((need) => `- ${need.id}: ${need.label} ${limit(need)}${need.value} ${need.unit} (${need.from})`)].join("\n");
