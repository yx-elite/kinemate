import { type AxisName, type ConceptIdea, type ConceptJoint, type ConceptView, type ConceptWhere, type Expr, GRIPS, DRIVES } from "@kinemate/schema";
import { type Linked, loopsOf } from "../linked.ts";
import { add, cross, dot, unit, type Vec } from "../matrix.ts";
import { ringsIn } from "./rings.ts";
import { AXIS, attemptsInto, type Box, type Problem, sizesOf } from "../resolve.ts";

// An idea with every sum worked out: what the sketch draws, the page moves and the checks read.

/** A disc, a roller or a column: from the middle of its one end along its axis. One with no length is a circle. */
export type Round = { at: Vec; axis: Vec; r: number; long: number };
export type Body = {
  id: string;
  name: string;
  kind: ConceptIdea["bodies"][number]["kind"];
  lines: Vec[][];
  boxes: Box[];
  rounds: Round[];
  grip: { at: Vec; by: (typeof GRIPS)[number] } | null;
  kg: number;
  /** The joint that moves it, or the body it lies on. */
  joint: string | null;
  on: string | null;
};
export type Mover = Linked & {
  name: string;
  body: string;
  /** Where its sign is drawn. */
  at: Vec;
  go: string | null;
  back: string | null;
  drive: { by: (typeof DRIVES)[number]; from: Vec | null; to: Vec | null; n: number } | null;
};
/** One step of the cycle, with when it starts. */
export type Act = { start: number; time: number } & ({ joint: string; to: number } | { hold: string; by: string });
export type Mechanism = {
  id: string;
  views: ConceptView[];
  sizes: Record<string, number>;
  points: Record<string, Vec>;
  bodies: Body[];
  joints: Mover[];
  acts: Act[];
  seconds: number;
};

const names = (list: Iterable<string>) => [...list].join(", ");

/**
 * The idea in numbers. What can't be worked out comes back as problems, in words for who wrote it; the mechanism is then not given.
 * `sizes` are other values for its sizes, such as those of the sliders.
 */
export function mechanismOf(idea: ConceptIdea, sizes: Record<string, number> = {}): { mechanism: Mechanism | null; problems: Problem[] } {
  const problems: Problem[] = [];
  const attempt = attemptsInto(problems);
  const chosen = idea.sizes.map((size) => (sizes[size.name] === undefined ? size : { ...size, value: sizes[size.name]! }));
  const all = sizesOf({ sizes: chosen, derived: idea.derived ?? [] });
  const n = (expr: Expr) => all.value(expr);
  const planned = new Map(idea.points.map((one) => [one.name, one]));
  const points = new Map<string, Vec>();
  const busy = new Set<string>();
  const pointAt = (name: string): Vec => {
    const known = points.get(name);
    if (known) return known;
    const one = planned.get(name);
    if (!one) throw new Error(`there is no point "${name}". There are: ${names(planned.keys())}`);
    if (busy.has(name)) throw new Error(`the point "${name}" needs itself, by way of others`);
    busy.add(name);
    const found = one.at ? at3(one.at) : one.meets ? meeting(one.meets, name) : null;
    if (!found) throw new Error(`the point "${name}" needs \`at\` or \`meets\``);
    points.set(name, found);
    return found;
  };
  const at3 = ([x, y, z]: readonly [Expr, Expr, Expr]): Vec => [n(x), n(y), n(z)];
  const place = (where: ConceptWhere): Vec => (typeof where === "string" ? pointAt(where) : at3(where));
  const meeting = ({ a, long, b, far, side }: NonNullable<ConceptIdea["points"][number]["meets"]>, name: string): Vec => {
    const [from, to, r, s] = [pointAt(a), pointAt(b), n(long), n(far)];
    const way = add(to, from, -1);
    const apart = Math.hypot(...way);
    if (apart > r + s + 1e-6) throw new Error(`the links can't meet at "${name}": ${a} and ${b} are ${short(apart)} mm apart, and the two links are ${short(r + s)} mm together`);
    if (apart < Math.abs(r - s) - 1e-6 || apart < 1e-6) throw new Error(`the links can't meet at "${name}": one is ${short(Math.abs(r - s))} mm longer than the other, and ${a} and ${b} are only ${short(apart)} mm apart`);
    const along = unit(way);
    const up = add(AXIS[side], along, -dot(AXIS[side], along));
    if (Math.hypot(...up) < 1e-6) throw new Error(`the \`side\` of "${name}" must look away from the line from ${a} to ${b}`);
    const foot = (apart ** 2 + r ** 2 - s ** 2) / (2 * apart);
    return add(add(from, along, foot), unit(up), Math.sqrt(Math.max(0, r ** 2 - foot ** 2)));
  };

  const twice = [...idea.bodies, ...idea.joints].map(({ id }) => id).filter((id, k, list) => list.indexOf(id) !== k);
  for (const id of new Set(twice)) problems.push({ about: id, text: "two bodies or joints have this id" });
  for (const size of chosen) if (size.value < size.min || size.value > size.max) problems.push({ about: size.name, text: `its value ${size.value} is outside its limits ${size.min} to ${size.max}` });
  for (const { name } of idea.points) attempt(name, () => pointAt(name));
  const known = new Map(idea.bodies.map((body) => [body.id, body]));
  const mover = new Map(idea.joints.map((joint) => [joint.moves, joint]));
  const body = (id: string) => {
    if (!known.has(id)) throw new Error(`there is no body "${id}". There are: ${names(known.keys())}`);
    return known.get(id)!;
  };
  const bodies = idea.bodies.flatMap((one) =>
    attempt(one.id, (): Body => {
      if (one.on) body(one.on);
      const boxes = (one.boxes ?? []).map(({ at, size }): Box => {
        const [[x, y, z], [w, d, h]] = [place(at), at3(size)];
        if (Math.min(w, d, h) <= 0) throw new Error("each size of a box must be over 0");
        return { from: [x - w / 2, y - d / 2, z], to: [x + w / 2, y + d / 2, z + h] };
      });
      const given = (one.rounds ?? []).map(({ at, axis = "+z", d, h }): Round => {
        const [r, long] = [n(d) / 2, n(h)];
        if (Math.min(r, long) <= 0) throw new Error("the diameter and the length of a round must be over 0");
        return { at: place(at), axis: AXIS[axis], r, long };
      });
      const { lines, rounds } = ringsIn((one.lines ?? []).map((line) => line.map(place)));
      if (boxes.length + lines.length + rounds.length + given.length === 0) throw new Error("it needs at least one line, box or round");
      return { id: one.id, name: one.name, kind: one.kind, lines, boxes, rounds: [...given, ...rounds], grip: one.grip ? { at: place(one.grip.at), by: one.grip.by } : null, kg: one.kg === undefined ? 0 : n(one.kg), joint: mover.get(one.id)?.id ?? null, on: one.on ?? null };
    }) ?? [],
  );
  /** The joint a body goes along with: its own, or that of what it lies on. */
  const jointOf = (id: string, seen: readonly string[] = []): string | null => {
    if (seen.includes(id)) throw new Error(`"${id}" lies on itself, by way of others`);
    return mover.get(id)?.id ?? (known.get(id)?.on ? jointOf(known.get(id)!.on!, [...seen, id]) : null);
  };
  const axisOf = ({ axis }: ConceptJoint): Vec => {
    if (typeof axis === "string") return AXIS[axis];
    const way = add(place(axis[1]), place(axis[0]), -1);
    if (Math.hypot(...way) < 1e-6) throw new Error("its axis needs two points that are apart");
    return unit(way);
  };
  const joints = idea.joints.flatMap((joint) =>
    attempt(joint.id, (): Mover => {
      const moves = body(joint.moves);
      if (idea.joints.some((other) => other !== joint && other.moves === joint.moves)) throw new Error(`two joints move "${joint.moves}". Put a body between them`);
      const on = joint.on ?? moves.on;
      if (on) body(on);
      const [from, to] = [n(joint.from), n(joint.to)];
      if (to <= from) throw new Error(`its upper limit ${short(to)} must be over its lower one ${short(from)}`);
      if (from > 0 || to < 0) throw new Error("0, where it is drawn, must lie within its limits");
      if (joint.follows && !idea.joints.some(({ id, follows }) => id === joint.follows!.joint && id !== joint.id && !follows)) throw new Error(`it follows "${joint.follows.joint}", which is no joint with a drive of its own`);
      const pinned = joint.pin && body(joint.pin.to) && jointOf(joint.pin.to);
      if (joint.pin && !pinned) throw new Error(`it is pinned to "${joint.pin.to}", which doesn't move. Turn it about that point instead`);
      const { drive } = joint;
      if (drive?.by === "cylinder" && !(drive.from && drive.to)) throw new Error("a cylinder needs `from`, its fixed end, and `to`, the end of its rod");
      const at = place(joint.at);
      return {
        ...{ id: joint.id, name: joint.name, kind: joint.kind, body: joint.moves, at, axis: axisOf(joint), origin: at, from, to },
        ...{ go: joint.go ?? null, back: joint.back ?? null, on: on ? jointOf(on) : null, driven: !!(drive || joint.follows) },
        follows: joint.follows ? { joint: joint.follows.joint, ratio: n(joint.follows.ratio) } : null,
        pin: joint.pin ? { joint: pinned!, at: place(joint.pin.at) } : null,
        drive: drive ? { by: drive.by, from: drive.from ? place(drive.from) : null, to: drive.to ? place(drive.to) : null, n: drive.n ?? 1 } : null,
      };
    }) ?? [],
  );
  const acts: Act[] = [];
  let before = 0;
  idea.cycle.forEach((step, k) =>
    attempt(`step ${k + 1}`, () => {
      const time = n(step.time);
      if (!(time > 0 && time <= 120)) throw new Error(`its time is ${short(time)} s, and must be over 0 and at most 120`);
      const start = step.beside && acts.length > 0 ? acts.at(-1)!.start : before;
      if ("joint" in step) {
        const joint = joints.find(({ id }) => id === step.joint);
        if (!joint) throw new Error(`there is no joint "${step.joint}"`);
        if (!joint.drive) throw new Error(`"${step.joint}" has no drive of its own, so no step moves it`);
        acts.push({ start, time, joint: joint.id, to: n(step.to) });
      } else {
        if (body(step.hold).kind !== "product") throw new Error(`"${step.hold}" is no product`);
        body(step.by);
        acts.push({ start, time, hold: step.hold, by: step.by });
      }
      before = Math.max(before, start + time);
    }),
  );
  if (problems.length > 0) return { mechanism: null, problems };
  for (const text of loopsOf(joints).problems) problems.push({ about: "pin", text });
  for (const joint of joints) if (!joint.driven && !loopsOf(joints).loops.some(({ loop }) => loop.followers.includes(joint.id))) problems.push({ about: joint.id, text: "nothing moves it: it needs a `drive`, a joint it `follows`, or a pin that closes a loop" });
  if (problems.length > 0) return { mechanism: null, problems };
  return { mechanism: { id: idea.id, views: [...new Set(idea.views)], sizes: all.all(), points: Object.fromEntries(points), bodies, joints, acts, seconds: Math.max(0, ...acts.map(({ start, time }) => start + time)) }, problems };
}

export const short = (value: number) => String(Number(value.toFixed(1)));
/** A way square to `axis`, the same each time. */
export const beside = (axis: Vec): Vec => unit(cross(axis, Math.abs(axis[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));
