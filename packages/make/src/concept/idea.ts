import { ConceptIdea } from "@kinemate/schema";
import { readAs } from "../read-plan.ts";
import { joined, keyOf } from "../plan-change.ts";
import type { Problem } from "../resolve.ts";
import { drivesOf } from "./drives.ts";
import { type Mechanism, mechanismOf, short } from "./mechanism.ts";
import { measuredOf } from "./needs.ts";
import { type Play, playOf } from "./stand.ts";

/** An idea nobody has said anything of yet. */
export const NO_IDEA = (id: string): ConceptIdea => ({ id, name: "", how: "", good: [], weak: "", parts: 0, views: [], sizes: [], points: [], bodies: [], joints: [], cycle: [] });

/** What Kinora sends of an idea: what is new or different, and what goes. */
export type IdeaChange = Partial<ConceptIdea> & { id: string; remove?: string[] };
/** What a list of an idea is known by. The steps of the cycle have no names, so a new cycle takes the old one's place. */
const LISTS = ["sizes", "derived", "points", "bodies", "joints", "sums"] as const;

/** `was` with a change put in: an entry with a known id or name takes the old one's place, and a new one goes at the end. */
export function changeIdea(was: ConceptIdea, { remove = [], ...change }: IdeaChange): ConceptIdea {
  const gone = new Set(remove);
  const lists = Object.fromEntries(LISTS.map((key) => [key, joined((was[key] ?? []).filter((entry) => !gone.has(keyOf(entry))), Array.isArray(change[key]) ? change[key] : [])]));
  return { ...was, ...change, ...lists } as ConceptIdea;
}

/** An idea as far as it is there: what can't be worked out yet is left out, so the sketch grows while it is written. Null when there is nothing to draw. */
export function ideaSoFar(sent: ConceptIdea): { idea: ConceptIdea; mechanism: Mechanism } | null {
  const fine = <T>(list: unknown, shape: { safeParse: (one: unknown) => { success: boolean; data?: T } }): T[] => (Array.isArray(list) ? list.flatMap((one) => (({ success, data }) => (success ? [data as T] : []))(shape.safeParse(one))) : []);
  const { shape } = ConceptIdea;
  let idea: ConceptIdea = {
    ...NO_IDEA(sent.id),
    ...Object.fromEntries((["name", "how", "good", "weak", "parts", "best", "views"] as const).flatMap((key) => (shape[key].safeParse(sent[key]).success && sent[key] !== undefined ? [[key, sent[key]]] : []))),
    ...{ sizes: fine(sent.sizes, shape.sizes.element), derived: fine(sent.derived, shape.sizes.element.pick({ name: true }).loose() as never), points: fine(sent.points, shape.points.element), bodies: fine(sent.bodies, shape.bodies.element), joints: fine(sent.joints, shape.joints.element), cycle: [] },
  };
  for (;;) {
    const { mechanism, problems } = mechanismOf(idea);
    if (mechanism) return mechanism.bodies.length > 0 ? { idea, mechanism } : null;
    const bad = new Set(problems.map(({ about }) => about));
    const without = <T>(list: readonly T[]) => list.filter((entry) => !bad.has(keyOf(entry)));
    // A pin that isn't there yet leaves its whole loop waiting.
    const joints = bad.has("pin") ? idea.joints.filter(({ drive }) => drive) : without(idea.joints);
    const next = { ...idea, points: without(idea.points), bodies: without(idea.bodies), joints };
    if (next.points.length + next.bodies.length + next.joints.length === idea.points.length + idea.bodies.length + idea.joints.length) return null;
    idea = next;
  }
}

/** Everything the programs found in an idea, for Kinora, and the mechanism when it can be drawn. */
export function lookOverIdea(sent: ConceptIdea): { idea: ConceptIdea | null; mechanism: Mechanism | null; play: Play | null; faults: Problem[] } {
  const read = readAs(ConceptIdea, sent);
  if (!read.data) return { idea: null, mechanism: null, play: null, faults: read.faults };
  const idea = read.data;
  const faults: Problem[] = [];
  for (const key of ["name", "how", "weak"] as const) if (!idea[key]) faults.push({ about: key, text: "is missing" });
  for (const key of ["good", "views", "sizes", "bodies", "joints"] as const) if (idea[key].length === 0) faults.push({ about: key, text: "is missing" });
  const { mechanism, problems } = mechanismOf(idea);
  faults.push(...problems);
  if (!mechanism) return { idea, mechanism, play: null, faults };
  const play = playOf(mechanism);
  for (const { step, why } of play.blocked) faults.push({ about: `step ${step + 1}`, text: why });
  const end = play.at(mechanism.seconds);
  for (const joint of mechanism.joints) if (joint.drive && Math.abs(end.values[joint.id]!) > 1e-6 && joint.to - joint.from < 360) faults.push({ about: joint.id, text: `the cycle leaves it at ${short(end.values[joint.id]!)}, and it must end at rest, at 0` });
  for (const size of idea.sizes)
    for (const value of [size.min, size.max]) {
      const [found] = mechanismOf(idea, { [size.name]: value }).problems;
      if (found) faults.push({ about: size.name, text: `at its limit ${value} the sketch can't be drawn: ${found.about}: ${found.text}` });
    }
  for (const drive of drivesOf(mechanism, play.at)) if (drive.cylinder?.bore === null) faults.push({ about: drive.joint, text: `its cylinder would need more than 63 mm bore: ${Math.round(drive.need)} N each. Take two, more time or another lever` });
  return { idea, mechanism, play, faults };
}

/** What the programs measured on an idea, in words for Kinora. */
export function ideaWords(mechanism: Mechanism, play: Play): string {
  const { load, lift, carry, turn, cycle_time, width, depth, height } = measuredOf(mechanism, play);
  const n = (value: number | undefined) => (value === undefined ? "-" : short(value));
  const drives = drivesOf(mechanism, play.at).map(({ name, by, n: many, need, unit, cylinder }) => `${name}: ${by}${many > 1 ? ` x ${many}` : ""}, needs ${Number(need.toPrecision(3))} ${unit}${cylinder ? `, so bore ${cylinder.bore ?? "over 63"} x ${short(cylinder.stroke)} at 6 bar, ${Math.round(cylinder.speed)} mm/s, ${short(cylinder.air)} l of air for a cycle` : ""}`);
  return [`Measured over the cycle: load ${n(load)} kg, lift ${n(lift)} mm, carry ${n(carry)} mm, turn ${n(turn)} deg, cycle ${n(cycle_time)} s, room ${n(width)} x ${n(depth)} x ${n(height)} mm.`, ...drives].join("\n");
}
