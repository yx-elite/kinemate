import type { MakePlan, PlanPart } from "@kinemate/schema";

const own = ({ places: _, ...part }: PlanPart) => JSON.stringify(part);

/** The made parts of `plan` that have got their holes, seats or screws since the `layout` they come from, and those that are new. */
export function detailed(plan: MakePlan, layout: MakePlan): Set<string> {
  const before = new Map(layout.parts.map((part) => [part.id, own(part)]));
  const known = new Set(layout.screws?.map(({ id }) => id));
  const screwed = new Set((plan.screws ?? []).filter(({ id }) => !known.has(id)).flatMap(({ through, into }) => [through, into].map((side) => side.split(/[.#]/)[0]!)));
  return new Set(plan.parts.filter((part) => part.kind === "made" && (before.get(part.id) !== own(part) || screwed.has(part.id))).map(({ id }) => id));
}
