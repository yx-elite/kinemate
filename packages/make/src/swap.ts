import type { MakePlan } from "@kinemate/schema";
import { type Part, resolvePlan } from "./resolve.ts";

// Another one of its family in the place of a bought part, such as a light profile for a standard one. Only what is as big outside and
// is held at the same places can just take its place: anything else changes the layout, which is asked for in the chat.

const NEAR = 0.01;

/** What stays of the old choices: one that names an entry of the catalogue needs no size and type beside it, and the other way round. */
const kept = (old: Record<string, string | number>, { entry, size, type }: Record<string, string | number>) => Object.fromEntries(Object.entries(old).filter(([name]) => (entry === undefined || (name !== "size" && name !== "type")) && ((size ?? type) === undefined || name !== "entry")));

/** The plan with other choices for one bought part. Throws in words when it would not fit where the old one is. */
export function swapped(plan: MakePlan, id: string, chosen: Record<string, string | number>): MakePlan {
  const next: MakePlan = { ...plan, parts: plan.parts.map((part) => (part.id === id && part.stock ? { ...part, stock: { ...part.stock, with: { ...kept(part.stock.with, chosen), ...chosen } } } : part)) };
  const [old, now] = [plan, next].map((one) => resolvePlan({ ...one, screws: [], sums: [], joints: [], cycle: [] })) as [Resolving, Resolving];
  const [before, after] = [old, now].map(({ machine }) => machine?.parts.find((part) => part.id === id));
  const why = before && after ? otherThan(before, after) : now.problems[0]?.text;
  if (why) throw new Error(why);
  return next;
}

type Resolving = ReturnType<typeof resolvePlan>;

/** What makes one part no stand-in for another. Null when it is one. */
function otherThan(before: Part, after: Part): string | null {
  const size = (part: Part) => part.box.to.map((to, k) => Number((to - part.box.from[k]!).toFixed(2))).join(" x ");
  if ([0, 1, 2].some((k) => Math.abs(before.box.from[k]! - after.box.from[k]!) > NEAR || Math.abs(before.box.to[k]! - after.box.to[k]!) > NEAR)) return `"${after.name}" is ${size(after)} mm and not ${size(before)} mm. Another outside size changes the layout: ask for it in the chat.`;
  for (const port of before.ports) {
    const other = after.ports.find(({ name }) => name === port.name);
    const same = other && Math.abs((other.hole?.outer ?? 0) - (port.hole?.outer ?? 0)) < NEAR && other.hole?.thread === port.hole?.thread && other.spots.length === port.spots.length && port.spots.every((spot, k) => spot.every((x, i) => Math.abs(x - other.spots[k]![i]!) < NEAR));
    if (!same) return `"${after.name}" is held at other places ("${port.name}"). Ask for it in the chat.`;
  }
  return null;
}
