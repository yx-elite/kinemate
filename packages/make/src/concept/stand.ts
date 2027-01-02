import { along } from "@kinemate/schema";
import { numberText, t } from "@kinemate/words";
import { angleText } from "../angle.ts";
import { followed, type JointValues, loopsOf } from "../linked.ts";
import { back, type Matrix, point, SAME, times } from "../matrix.ts";
import { movesOf } from "../pose.ts";
import type { Body, Mechanism, Mover } from "./mechanism.ts";
import { deepest, movedSolid, rangeOf, type Solid, solidsOf } from "./solids.ts";

// How the mechanism stands, how it gets from one place to the next, and what stands in its way. The page's buttons, its cycle and the
// checks all ask here, so nobody hears of a fault the others don't know.

/** How it stands: how far its drives went, and who has the product. What nobody took since the start lies where it was drawn. */
export type Stand = { values: JointValues; held: Readonly<Record<string, { by: string; grip: Matrix }>> };
export const atRest = (mechanism: Pick<Mechanism, "joints">): Stand => ({ values: Object.fromEntries(mechanism.joints.map(({ id }) => [id, 0])), held: {} });

/** What each body does against its place at rest. */
export function posesOf(mechanism: Pick<Mechanism, "bodies" | "joints">, { values, held }: Stand): Map<string, Matrix> {
  const moves = movesOf(mechanism.joints, followed(mechanism.joints, values));
  const byId = new Map(mechanism.bodies.map((body) => [body.id, body]));
  const done = new Map<string, Matrix>();
  const poseOf = (id: string): Matrix => {
    const known = done.get(id);
    if (known) return known;
    const body = byId.get(id)!;
    const hand = held[id];
    const pose = hand ? times(poseOf(hand.by), hand.grip) : body.joint ? moves.get(body.joint)! : body.on ? poseOf(body.on) : SAME;
    done.set(id, pose);
    return pose;
  };
  for (const { id } of mechanism.bodies) poseOf(id);
  return done;
}

/** Why something can't go on, in words for the person, and the bodies it is about. */
export type Blocked = { why: string; about: string[]; /** How far the joint came, when one was stopped on its way. */ at?: number };

/** How near a grip or a table must be to the product to have it, and how deep two things may stand in each other on a sketch, in mm. */
const [TOUCHES, DEEP] = [3, 1];
const mm = (value: number) => numberText(Math.round(value));
const degrees = (joint: Pick<Mover, "kind">, value: number) => joint.kind === "turn" ? angleText(value) : t("make.concept.mm", { n: numberText(value, 1) });

/** The bodies with their shapes, and which pairs never count: what hangs on each other, and what stands in each other as drawn. */
function shapesOf(mechanism: Pick<Mechanism, "bodies" | "joints">) {
  const shapes = new Map(mechanism.bodies.map((body) => [body.id, solidsOf(body)]));
  const free = new Set<string>();
  const key = (a: string, b: string) => (a < b ? `${a} ${b}` : `${b} ${a}`);
  const bodyOf = new Map(mechanism.joints.map((joint) => [joint.id, joint.body]));
  for (const body of mechanism.bodies) if (body.on) free.add(key(body.id, body.on));
  for (const joint of mechanism.joints) for (const other of [joint.on, joint.pin?.joint, joint.follows?.joint]) if (other) free.add(key(joint.body, bodyOf.get(other)!));
  const list = mechanism.bodies;
  list.forEach((a, k) => list.slice(k + 1).forEach((b) => deepest(shapes.get(a.id)!, shapes.get(b.id)!) > DEEP && free.add(key(a.id, b.id))));
  return { shapes, mayMeet: (a: string, b: string) => free.has(key(a, b)) };
}
const kept = new WeakMap<object, ReturnType<typeof shapesOf>>();
const shapesFor = (mechanism: Pick<Mechanism, "bodies" | "joints">) => {
  const found = kept.get(mechanism) ?? shapesOf(mechanism);
  kept.set(mechanism, found);
  return found;
};

/** The first two bodies that stand in each other there, or null. Lines have no thickness. */
function clashAt(mechanism: Mechanism, stand: Stand): { a: Body; b: Body; deep: number } | null {
  const { shapes, mayMeet } = shapesFor(mechanism);
  const poses = posesOf(mechanism, stand);
  const there = new Map<string, Solid[]>();
  const solids = (id: string) => there.get(id) ?? there.set(id, shapes.get(id)!.map((solid) => movedSolid(poses.get(id)!, solid))).get(id)!;
  const has = (a: Body, b: Body) => stand.held[a.id]?.by === b.id || stand.held[b.id]?.by === a.id;
  /** Two that go together never come nearer. */
  const together = (a: string, b: string) => poses.get(a)!.every((value, k) => Math.abs(value - poses.get(b)![k]!) < 1e-6);
  for (const [k, a] of mechanism.bodies.entries())
    for (const b of mechanism.bodies.slice(k + 1)) {
      if (mayMeet(a.id, b.id) || has(a, b) || together(a.id, b.id)) continue;
      const deep = deepest(solids(a.id), solids(b.id));
      if (deep > DEEP) return { a, b, deep };
    }
  return null;
}

/** How far a joint goes between two places that are looked at, and the most of them on one way. */
const APART = { slide: 4, turn: 2, most: 120 };

/** What stops `joint` on its way from where it stands to `to`. Null when nothing does. */
export function blockedOn(mechanism: Mechanism, stand: Stand, joint: string, to: number): Blocked | null {
  const moves = mechanism.joints.find(({ id }) => id === joint)!;
  const from = stand.values[joint] ?? 0;
  if (to > moves.to + 1e-6 || to < moves.from - 1e-6) return { about: [moves.body], at: from, why: t("make.concept.blocked.limit", { name: moves.name, to: degrees(moves, to), end: degrees(moves, to > moves.to ? moves.to : moves.from) }) };
  const open = openOn(mechanism, stand, moves, to);
  if (open) return open;
  const steps = Math.min(APART.most, Math.max(1, Math.ceil(Math.abs(to - from) / APART[moves.kind])));
  for (let k = 1; k <= steps; k++) {
    const at = from + ((to - from) * k) / steps;
    const clash = clashAt(mechanism, { ...stand, values: { ...stand.values, [joint]: at } });
    if (clash) return hit(moves, at, clash);
  }
  return null;
}
const hit = (moves: Mover, at: number, clash: { a: Body; b: Body }): Blocked => {
  // What goes along is told first, and what stands in its way last.
  const [a, b] = [clash.a, clash.b].sort((one, other) => Number(stands(one)) - Number(stands(other))) as [Body, Body];
  return { about: [a.id, b.id], at, why: t("make.concept.blocked.clash", { name: moves.name, at: degrees(moves, at), a: a.name, b: b.name }) };
};
const stands = ({ kind }: Body) => kind === "frame" || kind === "place";

/** A closed chain of links that comes apart before the joint is at `to`. */
function openOn(mechanism: Mechanism, stand: Stand, moves: Mover, to: number): Blocked | null {
  for (const { loop, reach, round } of loopsOf(mechanism.joints).loops) {
    const driver = mechanism.joints.find(({ id }) => id === loop.driver)!;
    const asked = followed(mechanism.joints, { ...stand.values, [moves.id]: to })[driver.id]!;
    if (round || (asked >= reach[0] - 0.01 && asked <= reach[1] + 0.01)) continue;
    return { about: loop.followers.map((id) => mechanism.joints.find((joint) => joint.id === id)!.body), at: asked > reach[1] ? reach[1] : reach[0], why: t("make.concept.blocked.open", { name: moves.name, to: degrees(driver, asked), end: degrees(driver, asked > reach[1] ? reach[1] : reach[0]) }) };
  }
  return null;
}

/** `by` takes the product, or gets it back. It stays where it is, so the two must touch. */
export function handOver(mechanism: Mechanism, stand: Stand, product: string, by: string): { stand: Stand } | Blocked {
  const poses = posesOf(mechanism, stand);
  const [thing, taker] = [product, by].map((id) => mechanism.bodies.find((body) => body.id === id)!) as [Body, Body];
  const solids = (body: Body) => solidsOf(body).map((solid) => movedSolid(poses.get(body.id)!, solid));
  const box = rangeOf(solids(thing));
  if (taker.grip) {
    const apart = -deepest([{ at: point(poses.get(by)!, taker.grip.at), ways: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], half: [0, 0, 0] }], solids(thing));
    if (apart > TOUCHES) return { about: [by, product], why: t("make.concept.blocked.grip", { by: taker.name, thing: thing.name, mm: mm(apart) }) };
  } else {
    // It lies on the highest thing of the taker's that is under it.
    const under = solids(taker).map((solid) => rangeOf([solid])).filter(({ from, to }) => [0, 1].every((k) => Math.min(to[k]!, box.to[k]!) - Math.max(from[k]!, box.from[k]!) > 0));
    if (under.length === 0) return { about: [by, product], why: t("make.concept.blocked.beside", { by: taker.name, thing: thing.name }) };
    const gaps = under.map(({ to }) => box.from[2] - to[2]);
    const gap = gaps.reduce((best, one) => (Math.abs(one) < Math.abs(best) ? one : best));
    if (Math.abs(gap) > TOUCHES) return { about: [by, product], why: t(gap > 0 ? "make.concept.blocked.falls" : "make.concept.blocked.deep", { by: taker.name, thing: thing.name, mm: mm(Math.abs(gap)) }) };
  }
  return { stand: { ...stand, held: { ...stand.held, [product]: { by, grip: times(back(poses.get(by)!), poses.get(product)!) } } } };
}

/** The cycle from rest: how it stands at any second, and the steps that can't be done as they are. */
export type Play = { seconds: number; at: (seconds: number) => Stand; blocked: (Blocked & { step: number })[] };
export function playOf(mechanism: Mechanism): Play {
  const { acts } = mechanism;
  const blocked: Play["blocked"] = [];
  const hands: { from: number; held: Stand["held"] }[] = [{ from: 0, held: {} }];
  const valuesAt = (seconds: number): JointValues => {
    const values: JointValues = { ...atRest(mechanism).values };
    for (const act of acts) {
      if (!("joint" in act) || seconds <= act.start) continue;
      const from = values[act.joint]!;
      values[act.joint] = from + (act.to - from) * along(Math.min(1, (seconds - act.start) / act.time), "smooth");
    }
    return values;
  };
  const at = (seconds: number): Stand => ({ values: valuesAt(seconds), held: hands.findLast(({ from }) => from <= seconds)!.held });
  const order = acts.map((act, step) => ({ act, step })).sort((a, b) => a.act.start - b.act.start);
  for (const { act, step } of order) {
    if ("hold" in act) {
      const given = handOver(mechanism, at(act.start), act.hold, act.by);
      if ("stand" in given) hands.push({ from: act.start, held: given.stand.held });
      else blocked.push({ ...given, step });
      continue;
    }
    const before = at(act.start);
    const moves = mechanism.joints.find(({ id }) => id === act.joint)!;
    const limit = act.to > moves.to + 1e-6 || act.to < moves.from - 1e-6 ? blockedOn(mechanism, before, act.joint, act.to) : openOn(mechanism, before, moves, act.to);
    if (limit) {
      blocked.push({ ...limit, step });
      continue;
    }
    const way = Math.abs(act.to - before.values[act.joint]!);
    const looks = Math.min(APART.most, Math.max(2, Math.ceil(way / APART[moves.kind])));
    for (let k = 1; k <= looks; k++) {
      const stand = at(act.start + (act.time * k) / looks);
      const clash = clashAt(mechanism, stand);
      if (!clash) continue;
      // Steps that go side by side both pass there: one of them tells it.
      if (!blocked.some(({ about }) => about.includes(clash.a.id) && about.includes(clash.b.id))) blocked.push({ ...hit(moves, stand.values[act.joint]!, clash), step });
      break;
    }
  }
  return { seconds: mechanism.seconds, at, blocked };
}

/** Each movement a person can ask for: its joint, and where it goes from where it stands. */
export function wayOf(joint: Mover, stand: Stand): { to: number; out: boolean } {
  const at = stand.values[joint.id] ?? 0;
  const far = Math.abs(joint.to) >= Math.abs(joint.from) ? joint.to : joint.from;
const out = Math.abs(at) < Math.abs(at - far);
  return { to: out ? far : 0, out };
}
