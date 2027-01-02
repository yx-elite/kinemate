import { add, back, type Box, boxOfBlock, isSmall, type Matrix, placedBox, planFaults, type Resolved, resolvePlan, times, type Vec } from "@kinemate/make";
import type { MakePlan } from "@kinemate/schema";

// What a size does to the machine while somebody pulls it, sums only. The screws take nearly all the time of a plan, so for each
// picture it is worked out without them, and every screw goes along with the part it sits on until the whole plan is there again.

export type Values = Readonly<Record<string, number>>;

export const withSizes = (plan: MakePlan, values: Values): MakePlan => ({ ...plan, sizes: plan.sizes.map((size) => (values[size.name] === undefined || values[size.name] === size.value ? size : { ...size, value: values[size.name]! })) });
/** The plan with all but what the screws bring. */
export const bareOf = (plan: MakePlan): MakePlan => ({ ...plan, screws: [] });

/** Whether two plain things say the same. */
export function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null || Array.isArray(a) !== Array.isArray(b)) return false;
  const [own, other] = [Object.keys(a), Object.keys(b)];
  return own.length === other.length && own.every((key) => same((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]));
}

type Part = Resolved["parts"][number];
/** What the shape of a part comes from. */
const shapeOf = ({ blocks, features, ports }: Part) => ({ blocks, features, ports: ports.map(({ name, out, spots, hole, fit }) => ({ name, out, spots, hole, fit })) });
/** The machine with other sizes, and the parts that are no longer the ones that were made. */
export type Sized = { machine: Resolved; reshaped: ReadonlySet<string> };

/**
 * The machine `was` with what is between `before` and `now` put in, which both may lack the screws. What the size doesn't reach keeps its
 * object, so nobody draws it again. A screw that `now` doesn't know goes along with what it sits on.
 */
export function sized(was: Resolved, before: Resolved, now: Resolved): Sized {
  const [old, next] = [before, now].map(({ parts }) => new Map(parts.map((part) => [part.id, part]))) as [Map<string, Part>, Map<string, Part>];
  const reshaped = new Set<string>();
  /** How far each copy is from where it was, and nothing for one that stands still. */
  const shifts = new Map<string, Matrix | null>();
  for (const [id, part] of next)
    part.copies.forEach((copy, k) => {
      const from = old.get(id)?.copies[k]?.place;
      shifts.set(copy.id, !from || same(from, copy.place) ? null : times(copy.place, back(from)));
    });
  const own = new Map(was.parts.flatMap((part) => part.copies.map((copy) => [copy.id, copy] as const)));
  const shiftOf = (id: string | null): Matrix | null => (id === null || !own.has(id) ? null : shifts.has(id) ? shifts.get(id)! : shiftOf(own.get(id)!.on));
  const parts = was.parts.flatMap((part): Part[] => {
    const [prev, fresh] = [old.get(part.id), next.get(part.id)];
    if (!fresh) {
      if (prev) return [];
      const copies = part.copies.map((copy) => {
        const shift = shiftOf(copy.on);
        return shift ? { ...copy, place: times(shift, copy.place) } : copy;
      });
      return [copies.every((copy, k) => copy === part.copies[k]) ? part : { ...part, copies }];
    }
    const stays = prev !== undefined && same(shapeOf(prev), shapeOf(fresh));
    if (!stays) reshaped.add(part.id);
    else if (same(prev.copies, fresh.copies)) return [part];
    return [{ ...(stays ? part : fresh), copies: fresh.copies }];
  });
  const known = new Set(was.parts.map(({ id }) => id));
  for (const [id, part] of next)
    if (!known.has(id)) {
      parts.push(part);
      reshaped.add(id);
    }
  return { machine: { ...now, parts, fastened: now.fastened.length > 0 ? now.fastened : was.fastened }, reshaped };
}

/** The bought parts of `plan` alone, each on the ground: whether the list has them. */
const boughtOf = (plan: MakePlan): MakePlan => ({ ...bareOf(plan), joints: [], cycle: [], sums: [], parts: plan.parts.filter(({ kind }) => kind === "bought").map((part) => ({ ...part, places: [{ on: "ground", port: part.places[0]!.port }] })) });
function onTheList(plan: MakePlan): boolean {
  const ids = new Set([...plan.parts.map(({ id }) => id), ...plan.derived.map(({ name }) => name)]);
  return !resolvePlan(boughtOf(plan)).problems.some(({ about }) => ids.has(about));
}

/** `value` for the size `name`, or the next real one when a bought part doesn't come in it: the next longer one first. Null when there is none. */
export function realValue(plan: MakePlan, name: string, value: number): number | null {
  const size = plan.sizes.find((one) => one.name === name);
  if (!size) return null;
  const fits = (one: number) => onTheList(withSizes(plan, { [name]: one }));
  if (fits(value)) return value;
  const whole = (from: number, to: number) => Array.from({ length: Math.max(0, Math.floor(to) - Math.ceil(from) + 1) }, (_, k) => Math.ceil(from) + k);
  return whole(value, size.max).find(fits) ?? whole(size.min, value).findLast(fits) ?? null;
}

/** The bought parts that become another one of their list. A profile is cut as long as you like, so it is none. */
export const swappedIn = (was: Resolved, now: Resolved): { was: string; now: string }[] =>
  now.parts.flatMap((part) => {
    const before = was.parts.find(({ id }) => id === part.id);
    return part.kind === "bought" && part.stock?.item !== "profile" && !isSmall(part) && before && before.name !== part.name ? [{ was: before.name, now: part.name }] : [];
  });

/** What a size breaks that was right before: two parts that stand in each other, holes with no metal between them, or a sum that no longer comes out. */
export type Broken = { kind: "clash"; about: string; /** The copies to mark. */ copies: string[]; a: string; b: string } | { kind: "holes"; about: string; copies: string[]; a: string } | { kind: "sum"; about: string; a: string; must: string | null };

/** Two boxes share room when they do by more than this on each side, in mm: a fit or a weld is no clash. */
const DEEP = 1;
/** Square to the machine, so its boxes are true. */
const upright = (place: Matrix) => [0, 1, 2, 4, 5, 6, 8, 9, 10].every((k) => Math.abs(place[k]!) < 1e-3 || Math.abs(Math.abs(place[k]!) - 1) < 1e-3);
/** A block as a box that lies all in it: a round one is narrower than its outside. */
function inner(block: Part["blocks"][number]): Box | null {
  if (block.shape === "box") return block;
  // A ring holds something, and has no inside.
  if (block.bore > 0) return null;
  const round = boxOfBlock(block);
  const less = (block.d / 2) * (1 - Math.SQRT1_2);
  const by = block.axis.map((x) => (Math.abs(x) > 0.5 ? 0 : less)) as unknown as Vec;
  return { from: add(round.from, by), to: add(round.to, by, -1) };
}
/** The pairs of copies that stand in each other at rest, as far as their blocks say. */
function meetings({ parts }: Resolved): Map<string, [Part, Part]> {
  const all = parts.filter((part) => !isSmall(part)).flatMap((part) => part.copies.filter(({ place }) => upright(place)).map((copy) => ({ part, id: copy.id, boxes: part.blocks.flatMap((block) => inner(block) ?? []).map((box) => placedBox(box, copy.place)) })));
  const meet = (a: Box, b: Box) => [0, 1, 2].every((i) => Math.min(a.to[i]!, b.to[i]!) - Math.max(a.from[i]!, b.from[i]!) > DEEP);
  const found = new Map<string, [Part, Part]>();
  all.forEach((a, k) => {
    for (const b of all.slice(k + 1)) if (a.boxes.some((one) => b.boxes.some((two) => meet(one, two)))) found.set(`${a.id} ${b.id}`, [a.part, b.part]);
  });
  return found;
}
/** What of `now` is wrong that was right in `was`, without the sums. */
export function brokenIn(was: Resolved, now: Resolved): Broken[] {
  const before = meetings(was);
  const clashes = new Map<string, Broken & { kind: "clash" }>();
  for (const [key, [a, b]] of meetings(now)) {
    if (before.has(key)) continue;
    const pair = `${a.id} ${b.id}`;
    clashes.set(pair, { kind: "clash", about: a.id, copies: [...(clashes.get(pair)?.copies ?? []), ...key.split(" ")], a: a.name, b: b.name });
  }
  const bad = new Set(planFaults(was).map(({ about }) => about));
  const holes = new Map<string, Broken>();
  for (const { about } of planFaults(now)) {
    const part = now.parts.find(({ id }) => id === about);
    if (!bad.has(about)) holes.set(about, { kind: "holes", about, copies: part?.copies.map(({ id }) => id) ?? [], a: part?.name ?? about });
  }
  return [...clashes.values(), ...holes.values()];
}
