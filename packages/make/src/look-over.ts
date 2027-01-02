import type { Concept, MakePlan, MakeProblem, MakeStep } from "@kinemate/schema";
import { checkNeeds, measuredMachine, needFaults, strayed } from "./concept/index.ts";
import { lookOverMachining } from "./machining.ts";
import type { Checked, Maker } from "./maker.ts";
import { unknownMaterials } from "./materials.ts";
import { placeFaults } from "./pins.ts";
import { planFaults } from "./plan-faults.ts";
import { sizeProblems } from "./plan-words.ts";
import { type Box, type Part, placedBox, type Problem, type Resolved, resolvePlan, resolveSoFar } from "./resolve.ts";
import { isChosen } from "./seams.ts";
import { workOutSums } from "./sums.ts";
import { tubeFaults } from "./weldment.ts";

/** The checks a machine goes through, each a program's work. */
export const CHECKS = ["plan", "sums", "holes", "teeth", "machining", "welds", "pins", "clashes", "flush", "air", "floating", "hands", "needs", "shapes"] as const;
export type Check = (typeof CHECKS)[number];
export type Fault = MakeProblem & { check: Check; /** Two parts that stand in each other as drawn, before anything moves. */ rest?: boolean };
/** What a layout isn't checked for: its parts have no holes, teeth or finished shapes yet. */
const LATER: ReadonlySet<Check> = new Set(["holes", "teeth", "machining", "welds", "pins", "air", "shapes"]);
const forStep = (step: MakeStep) => (fault: Fault) => step !== "layout" || !LATER.has(fault.check);

const as = <T extends MakeProblem>(check: Check, problems: readonly T[]): (T & { check: Check })[] => problems.map((problem) => ({ ...problem, check }));
const partOf = (copy: string) => copy.split("#")[0]!;

/** What is nearest to a part that hangs in the air, how far and which way, so that one change mends it. Measured on the outer boxes. */
function nearest(box: Box | undefined, others: readonly { id: string; box: Box }[]): string {
  if (!box) return "";
  const ways = others.map(({ id, box: other }) => ({ id, way: [0, 1, 2].map((k) => Math.max(0, other.from[k]! - box.to[k]!) - Math.max(0, box.from[k]! - other.to[k]!)) }));
  const far = (way: readonly number[]) => Math.hypot(...way);
  const first = ways.reduce<(typeof ways)[number] | null>((best, one) => (!best || far(one.way) < far(best.way) ? one : best), null);
  if (!first) return "";
  const along = first.way.flatMap((by, k) => (Math.abs(by) > 0.005 ? [`${Number(Math.abs(by).toFixed(2))} mm along ${by > 0 ? "+" : "-"}${"xyz"[k]}`] : []));
  return along.length > 0 ? `. The nearest part is "${first.id}", ${along.join(" and ")} from it` : `. Its outer box reaches "${first.id}", but the two don't touch`;
}

/** Clashes, floating parts and empty hands in words, the same pair of parts once. */
export function foundIn(machine: Resolved, checked: Checked): Fault[] {
  const names = new Map(machine.parts.map((part) => [part.id, part.name]));
  const groups = new Map<string, { first: Checked["clashes"][number]; n: number }>();
  for (const clash of checked.clashes) {
    const key = clash.parts.map(partOf).sort().join();
    const group = groups.get(key);
    if (group) group.n++;
    else groups.set(key, { first: clash, n: 1 });
  }
  const boxes = machine.parts.filter(({ kind }) => kind !== "product").flatMap((part) => part.copies.map((copy) => ({ id: copy.id, box: placedBox(part.box, copy.place) })));
  const clashes = [...groups.values()].map(({ first: { parts, mm3, at, where, rest }, n }): Fault => {
    const [x, y, z, w, d, h] = where.map((v) => v.toFixed(0));
    const when = rest ? (at > 0 ? `at rest, worst at ${at} s of the cycle` : "at rest") : `while it moves, worst at ${at} s of the cycle`;
    return { check: "clashes", about: parts[0], rest, text: `"${parts[0]}" (${names.get(partOf(parts[0]))}) and "${parts[1]}" (${names.get(partOf(parts[1]))}) stand in each other ${when}: ${mm3.toFixed(0)} mm³, ${w} x ${d} x ${h} mm in size, round (${x}, ${y}, ${z}) of the machine${n > 1 ? `. So do ${n - 1} more copies of them` : ""}` };
  });
  const loose = new Set(checked.floating);
  const floating = checked.floating
    .filter((id, k) => checked.floating.findIndex((other) => partOf(other) === partOf(id)) === k)
    .map((id): Fault => ({ check: "floating", about: partOf(id), text: `"${id}" (${names.get(partOf(id))}) hangs in the air: it touches nothing that leads to the ground${nearest(boxes.find((one) => one.id === id)?.box, boxes.filter((one) => !loose.has(one.id)))}` }));
  const hands = checked.empty.map(({ step, thing, by }): Fault => ({ check: "hands", about: step, text: `"${by}" takes "${thing}" (${names.get(partOf(thing))}) there, but the two don't touch then, nor does anything that is one piece with "${by}": check where the joints stand at that moment, and the heights` }));
  const grooves = [...new Map(checked.grooves.map((one) => [one.parts.map(partOf).sort().join(), one] as const)).values()].map(({ parts, open, wide, where }): Fault => ({
    check: "flush",
    about: partOf(open),
    text: `"${partOf(open)}" (${names.get(partOf(open))}) has a broken or round edge about ${wide} mm wide where it meets "${partOf(parts.find((one) => one !== open)!)}", at (${where.join(", ")}) of the machine: a groove shows between two faces that run on as one. Keep that edge sharp. If you want the line, say so in \`choices\`: rule "groove", with its reason`,
  }));
  return [...clashes, ...grooves, ...floating, ...hands];
}

/** What the machine does against what was asked for, and against the idea the engineer chose. Empty for a machine with no concept. */
export function lookOverNeeds(machine: Resolved, concept: Concept | null, chosen: string | null): Fault[] {
  const idea = concept?.ideas.find(({ id }) => id === chosen);
  return concept && idea ? as("needs", [...strayed(machine, idea), ...needFaults(checkNeeds(concept.needs, measuredMachine(machine)))]) : [];
}

/** Leaves out what the plan chose on purpose. */
const notChosen = (machine: Resolved) => ({ may }: Problem) => !may || !isChosen(machine.choices, may.rule, may.parts);
/** Outer faces that almost run on as one. */
const unevenOf = (machine: Resolved) => as("flush", machine.uneven.filter(notChosen(machine)));

/** Air connections whose fitting finds no room. */
const airless = (machine: Resolved) => as("air", machine.unaired.filter(notChosen(machine)));

/** Hollows that should be a tube, and tubes nobody sells. */
const tubeless = (machine: Resolved) => as("plan", tubeFaults(machine.parts).filter(notChosen(machine)));

/** What is wrong with the seams of the welded parts, found on their real solids. */
export async function lookOverWelds(maker: Maker, machine: Resolved): Promise<Fault[]> {
  const found = await maker.welds(machine.parts.filter(({ weldment }) => weldment));
  return as("welds", Object.entries(found).flatMap(([about, { faults }]) => faults.map((text) => ({ about, text }))));
}

/** What of the made parts no shop can cut. */
const cutFaults = (machine: Resolved) => as("machining", lookOverMachining(machine).flatMap(({ faults }) => faults));

/** Joints that need pins, and those with too many. */
const unplaced = (machine: Resolved, plan: MakePlan) => as("pins", placeFaults(machine, plan.screws ?? []).filter(notChosen(machine)));

/** Everything that can be said of a plan alone, without a single shape. `machine` is null when its parts can't be placed. */
export function lookOverPlan(plan: MakePlan, step: MakeStep = "details"): { machine: Resolved | null; faults: Fault[] } {
  const { machine, problems } = resolvePlan(plan);
  if (!machine) return { machine, faults: as("plan", problems) };
  return { machine, faults: [...as("plan", sizeProblems(plan)), ...as("sums", [...workOutSums(plan, machine).problems, ...unknownMaterials(machine.parts)]), ...as("holes", planFaults(machine)), ...as("teeth", machine.unmeshed), ...cutFaults(machine), ...tubeless(machine), ...unplaced(machine, plan), ...unevenOf(machine), ...airless(machine)].filter(forStep(step)) };
}

/** The same for a plan that still grows. `open` is what waits for a later step, and no fault. */
export function lookOverSoFar(plan: MakePlan, step: MakeStep = "details"): { machine: Resolved | null; faults: Fault[]; open: Problem[] } {
  const { machine, open, faults } = resolveSoFar(plan);
  const found = machine ? [...as("holes", planFaults(machine)), ...as("teeth", machine.unmeshed), ...cutFaults(machine), ...tubeless(machine), ...unplaced(machine, plan), ...unevenOf(machine), ...airless(machine)].filter((one) => forStep(step)(one)) : [];
  return { machine, open: [...open, ...found.filter((one) => one.open)], faults: [...as("plan", faults), ...as("plan", sizeProblems(plan)), ...found.filter((one) => !one.open)] };
}

/** The plan as real shapes: bought parts from our list, made ones as their blocks with every hole. `draw` gives the folder of each. A plan that isn't `whole` yet is looked at less often: it changes with the next step. */
export async function lookOverBlocks(maker: Maker, machine: Resolved, whole: boolean, draw: (parts: readonly Part[]) => Promise<(id: string) => string>): Promise<{ faults: Fault[]; apart: number }> {
  const checked = await maker.check(machine, await draw(machine.parts), whole);
  return { faults: foundIn(machine, checked), apart: checked.apart };
}
