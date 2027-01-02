import { along } from "@kinemate/schema";
import { followed, type JointValues, type Linked } from "./linked.ts";
import { back, type Matrix, point, SAME, times, turned, moved, type Vec } from "./matrix.ts";
import { type Box, boxOfBoxes, placedBox, type Resolved } from "./resolve.ts";

/** Where every joint stands at `seconds` of the cycle. */
export function jointsAt(machine: Pick<Resolved, "joints" | "steps">, seconds: number): JointValues {
  const values: JointValues = Object.fromEntries(machine.joints.map((joint) => [joint.id, 0]));
  for (const step of machine.steps) {
    if (seconds <= step.start) continue;
    const from = values[step.joint] ?? 0;
    values[step.joint] = from + (step.to - from) * along(Math.min(1, (seconds - step.start) / step.time), "smooth");
  }
  return followed(machine.joints, values);
}

/** What each joint does to what it moves, with the joints it rides on, by the joint's id. */
export function movesOf(joints: readonly Pick<Linked, "id" | "kind" | "axis" | "origin" | "on">[], values: JointValues): Map<string, Matrix> {
  const byId = new Map(joints.map((joint) => [joint.id, joint]));
  const done = new Map<string, Matrix>();
  const moveOf = (id: string | null): Matrix => {
    const joint = byId.get(id ?? "");
    if (!joint) return SAME;
    const known = done.get(joint.id);
    if (known) return known;
    const value = values[joint.id] ?? 0;
    const own = joint.kind === "slide" ? moved(joint.axis.map((x) => x * value) as Vec) : turned(joint.axis, value, joint.origin);
    const move = times(moveOf(joint.on), own);
    done.set(joint.id, move);
    return move;
  };
  for (const joint of joints) moveOf(joint.id);
  return done;
}

/** How far a joint goes at most between two moments that are checked, in mm or degrees, and how many of them a step has. */
const APART = { slide: 20, turn: 6, least: 4, most: 16 };

/** The moments worth checking: the start and the end of every step, and as many between as its way asks for. */
export function moments(machine: Pick<Resolved, "joints" | "steps" | "holds">): number[] {
  const kinds = new Map(machine.joints.map((joint) => [joint.id, joint.kind]));
  const during = machine.steps.flatMap((step) => {
    const way = Math.abs(step.to - jointsAt(machine, step.start)[step.joint]!);
    const n = Math.max(APART.least, Math.min(APART.most, Math.ceil(way / APART[kinds.get(step.joint)!])));
    return Array.from({ length: n + 1 }, (_, k) => step.start + (step.time * k) / n);
  });
  return [...new Set([0, ...during, ...machine.holds.flatMap((hold) => [hold.start, hold.start + hold.time])].map((at) => Number(at.toFixed(3))))].sort((a, b) => a - b);
}

/** How far any corner of a part goes at most between two looks of the clash check, in mm. Two parts that are thicker than this together never pass through each other unseen. */
export const LOOK_APART = 5;
/** Never closer than this, in seconds, and never more looks than this in one cycle: a crank that turns many times gets looks farther apart. */
const [LEAST_APART, MOST_LOOKS] = [0.002, 400];

/** The moments the clash check looks at: those of `moments`, and as many between as the quickest part asks for. `apart` says how far a part goes between two of them, in mm. */
export function closeMoments(machine: Resolved): { looks: number[]; apart: number } {
  const cycle = cycleOf(machine);
  const copies = machine.parts.flatMap((part) => part.copies.map(({ id, place }) => ({ id, corners: cornersOf(part.box).map((at) => point(place, at)) })));
  const standsAt = (seconds: number) => {
    const moves = cycle.at(seconds);
    return copies.map(({ id, corners }) => (moves[id] ? corners.map((at) => point(moves[id]!, at)) : corners));
  };
  type Look = { at: number; stands: Vec[][] };
  const between = (from: Look, to: Look, apart: number): number[] => {
    if (to.at - from.at < 2 * LEAST_APART || !from.stands.some((corners, k) => corners !== to.stands[k] && corners.some((at, c) => Math.hypot(...at.map((x, i) => x - to.stands[k]![c]![i]!)) > apart))) return [];
    const at = Number(((from.at + to.at) / 2).toFixed(4));
    const middle = { at, stands: standsAt(at) };
    return [...between(from, middle, apart), at, ...between(middle, to, apart)];
  };
  const ends = moments(machine).map((at): Look => ({ at, stands: standsAt(at) }));
  for (let apart = LOOK_APART; ; apart *= 2) {
    const looks = ends.flatMap((look, k) => [look.at, ...(ends[k + 1] ? between(look, ends[k + 1]!, apart) : [])]);
    if (looks.length <= MOST_LOOKS || looks.length === ends.length) return { looks, apart };
  }
}
const cornersOf = ({ from, to }: Box): Vec[] => Array.from({ length: 8 }, (_, k) => [0, 1, 2].map((i) => ((k >> i) & 1 ? to : from)[i]!) as Vec);

/** Every joint at the end that is the farthest from rest. */
export const farEnds = (machine: Pick<Resolved, "joints">): JointValues => followed(machine.joints, Object.fromEntries(machine.joints.map(({ id, from, to }) => [id, Math.abs(to) >= Math.abs(from) ? to : from])));

/** The box round all a machine goes through: at rest, at its far ends and in its cycle, with what it carries. */
export function reachOf(machine: Resolved): Box {
  const cycle = cycleOf(machine);
  const all = machine.parts.flatMap((part) => part.copies.map((copy) => ({ id: copy.id, place: copy.place, box: part.box })));
  return boxOfBoxes([posesAt(machine, farEnds(machine)), ...moments(machine).map(cycle.at)].flatMap((moves) => all.map(({ id, place, box }) => placedBox(box, moves[id] ? times(moves[id], place) : place))));
}

/** What each moving copy does with the joints at `values`, by its id. */
export function posesAt(machine: Pick<Resolved, "joints">, values: JointValues): Record<string, Matrix> {
  const moves = movesOf(machine.joints, followed(machine.joints, values));
  return Object.fromEntries(machine.joints.flatMap((joint) => joint.moves.map((copy) => [copy, moves.get(joint.id)!])));
}

/**
 * Where every copy is at any time of the cycle: the one sum the page plays, the check looks at and the pictures show.
 * A copy goes along with what has it: first what it sits on, then whoever took it last. It keeps its place as it changes
 * hands, so it goes on from where it was left.
 */
export function cycleOf(machine: Pick<Resolved, "parts" | "joints" | "steps" | "holds">) {
  const copies = new Map(machine.parts.flatMap((part) => part.copies.map((copy) => [copy.id, copy])));
  /** Who took each copy, one after the other, and how it lies in that hand. */
  const taken = new Map<string, { from: number; by: string; grip: Matrix }[]>();
  const handOf = (id: string, seconds: number) => taken.get(id)?.findLast((hand) => hand.from <= seconds);
  /** What each copy does against its place at rest. */
  const movesAt = (seconds: number) => {
    const moves = movesOf(machine.joints, jointsAt(machine, seconds));
    const done = new Map<string, Matrix>();
    const moveOf = (id: string | null): Matrix => {
      const copy = copies.get(id ?? "");
      if (!copy) return SAME;
      const known = done.get(copy.id);
      if (known) return known;
      const hand = handOf(copy.id, seconds);
      const move = hand ? times(moveOf(hand.by), hand.grip) : copy.joint ? moves.get(copy.joint)! : moveOf(copy.on);
      done.set(copy.id, move);
      return move;
    };
    return moveOf;
  };
  for (const { things, by, start } of machine.holds)
    for (const thing of things) {
      const moveOf = movesAt(start);
      taken.set(thing, [...(taken.get(thing) ?? []), { from: start, by, grip: times(back(moveOf(by)), moveOf(thing)) }]);
    }
  return {
    /** The move of every copy that is not at its place at rest, by its id. */
    at(seconds: number): Record<string, Matrix> {
      const moveOf = movesAt(seconds);
      return Object.fromEntries([...copies.keys()].map((id) => [id, moveOf(id)] as const).filter(([, move]) => move.some((value, k) => value !== SAME[k])));
    },
    /** The joint the copy `id` goes along with then: its own, or that of whoever has it. */
    carrier(id: string, seconds: number): string | null {
      const jointOf = (at: string | null): string | null => {
        const copy = copies.get(at ?? "");
        const hand = copy && handOf(copy.id, seconds);
        return !copy ? null : hand ? jointOf(hand.by) : (copy.joint ?? jointOf(copy.on));
      };
      return jointOf(id);
    },
    /** All that is one piece with the copy `id` then, without `things` and what lies on them: what hangs on the same joint, or stands still like it. */
    oneWith(id: string, seconds: number, things: readonly string[]): string[] {
      const rootOf = (at: string | null): string | null => {
        const copy = copies.get(at ?? "");
        const hand = copy && handOf(copy.id, seconds);
        return !copy ? null : things.includes(copy.id) ? copy.id : hand ? rootOf(hand.by) : (copy.joint ?? rootOf(copy.on));
      };
      const root = rootOf(id);
      return [...copies.keys()].filter((other) => rootOf(other) === root);
    },
  };
}
