import { type Said, say } from "@kinemate/words";
import { z } from "zod";
import { type Belt, type Group, MotionStep, type Proposal } from "./ai-run.ts";
import { CycleId, CYCLES_MAX, FIRST_CYCLE } from "./cycle-id.ts";
import { UpdateQuestion } from "./keep-work.ts";
import { pinLoops } from "./linkage.ts";
import { Tours } from "./look.ts";
import { applyChanges, changesBetween, EMPTY_MOTION, mergeProposal, type MotionChange, MotionFile, motionProblems, ownerOf, Seconds } from "./motion.ts";
import type { PlayedBelt, PlayedGroup, PlayedMotion, PlayedStep } from "./playback.ts";
import { addProblem } from "./said.ts";

// A module's motion.json: what moves, and one cycle or several. Several cycles, such as Normal and Reject, share the
// belts, groups and stations, and each has its own steps and target. Everything that plays, edits or measures a
// motion works on one cycle, a `MotionFile`: `cycleOf` takes it out of the file and `putCycle` puts it back. They are
// the one place that knows how the cycles lie in the file, so no change of one cycle can lose another.
// See "Several cycles" in docs/motion.md.

/** The longest name of a cycle. */
export const CYCLE_NAME_MAX = 40;

export const CycleName = z.string().trim().min(1).max(CYCLE_NAME_MAX);

/** One of several cycles: its steps, the cycle time you aim for, and what an update left to check about its steps. */
export const Cycle = z.object({
  id: CycleId,
  /** Absent for the cycle a module starts with, until someone names it. */
  name: CycleName.optional(),
  /** The proposal its steps were last accepted from, as in `MotionFile`. */
  fromProposal: MotionFile.shape.fromProposal,
  steps: z.array(MotionStep),
  target: Seconds.optional(),
  toCheck: z.array(UpdateQuestion).min(1).optional(),
});
export type Cycle = z.infer<typeof Cycle>;

/** What every cycle of a motion.json shares. */
const { format: _format, fromProposal: _from, steps: _steps, target: _target, ...shared } = MotionFile.shape;

/**
 * motion.json with several cycles, in the builder's order. The first is the main one, which shows wherever nobody
 * picked one. All else is as in `MotionFile`, and belongs to all of them.
 */
export const CyclesFile = z
  .object({
    format: z.literal(2),
    ...shared,
    cycles: z.array(Cycle).min(1).max(CYCLES_MAX),
  })
  .superRefine((file, context) => {
    for (const said of cyclesProblems(file)) addProblem(context, said);
  });
export type CyclesFile = z.infer<typeof CyclesFile>;

/** What a motion.json holds: of format 1 with one cycle, which Kinemate 0.1.0 reads too, or of format 2 with several. */
export const SavedMotion = z.discriminatedUnion("format", [MotionFile, CyclesFile]);
export type SavedMotion = z.infer<typeof SavedMotion>;

/** What a cycle is called: its name, or its number while nobody named it. */
export const saidCycle = ({ name }: Pick<Cycle, "name">, at: number): Said => (name === undefined ? say("motion.cycleNumber", { number: at + 1 }) : { asIs: name });

/** What doesn't fit together in a file with several cycles: two with one id, or a cycle that doesn't fit what moves. */
function cyclesProblems(file: CyclesFile): Said[] {
  const ids = file.cycles.map(({ id }) => id);
  const twice = ids.filter((id, at) => ids.indexOf(id) < at).map((id) => say("motion.problems.nameTwice", { name: id }));
  // What is wrong with what moves is wrong in every cycle, and is said once.
  const shared = new Set(motionProblems({ ...file, steps: [] }).map((said) => JSON.stringify(said)));
  const inCycles = file.cycles.flatMap((cycle, at) =>
    motionProblems({ ...file, steps: cycle.steps }).flatMap((problem) => (shared.has(JSON.stringify(problem)) ? [] : [say("motion.problems.inCycle", { cycle: saidCycle(cycle, at), problem })])),
  );
  return [...twice, ...[...shared].map((said) => JSON.parse(said) as Said), ...inCycles];
}

/** What belongs to one cycle alone, besides what an update left to check. */
const ownOf = ({ fromProposal, steps, target }: Pick<MotionFile, "fromProposal" | "steps" | "target">) => ({ ...(fromProposal !== undefined && { fromProposal }), steps, ...(target !== undefined && { target }) });

/** The cycles of a module, the main one first. One that has no motion yet has none. */
export function cyclesOf(saved: SavedMotion | null): Cycle[] {
  if (!saved) return [];
  if (saved.format === 2) return saved.cycles;
  return [{ id: FIRST_CYCLE, ...ownOf(saved) }];
}

/** The cycle a question of an update is about, or undefined for one about what moves, in all of them. */
export const cycleAsked = ({ asks, id }: UpdateQuestion): string | undefined => (asks === "reach" ? (/@([a-z0-9-]+)$/.exec(id)?.[1] ?? FIRST_CYCLE) : undefined);
/** The id of question `id` when it is about the steps of `cycle`: the first one's stay as they were before there were several. */
export const askedOf = (cycle: string, id: string) => (cycle === FIRST_CYCLE ? id : `${id}@${cycle}`);

/** Whether a question of an update is about the steps of one cycle. Every other is about what moves, in all of them. */
const isOfSteps = ({ asks }: UpdateQuestion) => asks === "reach";

/** `toCheck` as a file has it: left out for none. */
const checking = (toCheck: readonly UpdateQuestion[]) => toCheck.length > 0 && { toCheck: [...toCheck] };

/** Cycle `id` of a motion.json as a motion of its own, or the main one without `id`. Undefined when the file has no such cycle. */
export function cycleOf(saved: SavedMotion, id?: string): MotionFile | undefined {
  if (saved.format === 1) return id === undefined || id === FIRST_CYCLE ? saved : undefined;
  const { cycles, toCheck = [], ...shared } = saved;
  const cycle = id === undefined ? cycles[0] : cycles.find((one) => one.id === id);
  if (!cycle) return undefined;
  return { ...shared, format: 1, ...ownOf(cycle), ...checking([...toCheck, ...(cycle.toCheck ?? [])]) };
}

/** Everything an update left to check, in every cycle. */
export const leftToCheck = (saved: SavedMotion | null): UpdateQuestion[] => [...(saved?.toCheck ?? []), ...(saved?.format === 2 ? saved.cycles.flatMap(({ toCheck = [] }) => toCheck) : [])];

/** The main cycle, or null before there is a motion. */
export const mainCycle = (saved: SavedMotion | null): MotionFile | null => (saved ? cycleOf(saved)! : null);

/**
 * The motion.json with cycle `id` as `motion` has it, or the main one without `id`. The belts, groups and stations of
 * `motion` are those of every cycle from then on, and nothing else of the others changes. Check the result with
 * `SavedMotion`: another cycle may need what `motion` left out.
 */
export function putCycle(saved: SavedMotion | null, id: string | undefined, motion: MotionFile): SavedMotion {
  const at = id ?? cyclesOf(saved)[0]?.id ?? FIRST_CYCLE;
  if (!saved || saved.format === 1) {
    if (at !== FIRST_CYCLE) throw new Error(`There is no cycle "${at}".`);
    return motion;
  }
  if (!saved.cycles.some((cycle) => cycle.id === at)) throw new Error(`There is no cycle "${at}".`);
  const { format: _, fromProposal: _own, steps: _steps, target: _target, toCheck = [], ...shared } = motion;
  const put = ({ id, name }: Cycle): Cycle => ({ id, ...(name !== undefined && { name }), ...ownOf(motion), ...checking(toCheck.filter(isOfSteps)) });
  return { ...shared, format: 2, ...checking(toCheck.filter((question) => !isOfSteps(question))), cycles: saved.cycles.map((cycle) => (cycle.id === at ? put(cycle) : cycle)) };
}

/** Every cycle but `id`, or but the main one without `id`. */
export function otherCycles(saved: SavedMotion | null, id?: string): Cycle[] {
  const cycles = cyclesOf(saved);
  const own = id ?? cycles[0]?.id;
  return cycles.filter((cycle) => cycle.id !== own);
}

const At = z.int().min(0);
/**
 * One change of the list of cycles, by the window that builds. `at` is the place in the list: 0 is the main one.
 * `tours` are those of a cycle that comes back, or of a copy. The page gives a new cycle its id, so undo can take just that one away again, and a redo bring it back.
 */
export const CyclesChange = z.discriminatedUnion("change", [
  z.object({ change: z.literal("add"), cycle: Cycle, at: At, tours: Tours.optional() }),
  z.object({ change: z.literal("remove"), id: CycleId }),
  z.object({ change: z.literal("name"), id: CycleId, name: CycleName.nullable() }),
  z.object({ change: z.literal("place"), id: CycleId, at: At }),
]);
export type CyclesChange = z.infer<typeof CyclesChange>;

/**
 * `saved` with `changes` made to its list of cycles, or undefined when one is about a cycle that isn't there. What moves
 * stays as it is, and so do the steps of every cycle. With only the first cycle left it is a file of format 1 again, and that one
 * has no name. Check the result with `SavedMotion`.
 */
export function changeCycles(saved: SavedMotion | null, changes: readonly CyclesChange[]): SavedMotion | undefined {
  const { format: _, fromProposal: _from, steps: _steps, target: _target, toCheck = [], ...shared } = { ...EMPTY_MOTION, ...(saved?.format === 1 && saved) };
  const file: CyclesFile = saved?.format === 2 ? saved : { ...shared, format: 2, ...checking(toCheck.filter((question) => !isOfSteps(question))), cycles: cyclesOf(saved ?? EMPTY_MOTION).map((cycle) => ({ ...cycle, ...checking(toCheck.filter(isOfSteps)) })) };
  let cycles = file.cycles;
  for (const change of changes) {
    if (change.change === "add") {
      cycles = cycles.toSpliced(change.at, 0, change.cycle);
      continue;
    }
    const found = cycles.find((cycle) => cycle.id === change.id);
    if (!found) return undefined;
    const { id, name: __, ...rest } = found;
    if (change.change === "name") cycles = cycles.map((cycle) => (cycle === found ? { id, ...(change.name !== null && { name: change.name }), ...rest } : cycle));
    else {
      cycles = cycles.filter((cycle) => cycle !== found);
      if (change.change === "place") cycles = cycles.toSpliced(change.at, 0, found);
    }
  }
  const [only] = cycles;
  return cycles.length === 1 && only!.id === FIRST_CYCLE ? cycleOf({ ...file, cycles })! : { ...file, cycles };
}

/** The changes that make the list `from` into `to`. Steps are left out of it, but for those of a cycle that comes back. */
export function cyclesBetween(from: readonly Cycle[], to: readonly Cycle[]): CyclesChange[] {
  const stays = new Set(to.map(({ id }) => id));
  const changes: CyclesChange[] = from.flatMap(({ id }) => (stays.has(id) ? [] : [{ change: "remove", id }]));
  const now = from.filter(({ id }) => stays.has(id));
  for (const [at, cycle] of to.entries()) {
    const was = now.findIndex(({ id }) => id === cycle.id);
    if (was < 0) changes.push({ change: "add", cycle, at });
    else if (was !== at) changes.push({ change: "place", id: cycle.id, at });
    now.splice(at, 0, was < 0 ? cycle : now.splice(was, 1)[0]!);
    if (now[at]!.name !== cycle.name) changes.push({ change: "name", id: cycle.id, name: cycle.name ?? null });
  }
  return changes;
}

/**
 * The ids of the belts and groups a cycle with these steps needs to play as it does, and the names of its stations: what its
 * steps move, everything that moves along (what rides on it or is mounted on it, a pulley its belt turns, the rest of a pinned loop,
 * and what a lift takes), what stands elsewhere than drawn, and all that holds these, to the end of each chain.
 */
export function neededBy({ belts, groups, stations }: Pick<PlayedMotion, "belts" | "groups" | "stations">, steps: readonly PlayedStep[]): { things: Set<string>; stations: Set<string> } {
  type Thing = PlayedBelt | PlayedGroup;
  const all: readonly Thing[] = [...belts, ...groups];
  const byId = new Map(all.map((thing) => [thing.id, thing]));
  for (const group of groups) if (group.kind === "carried") for (const copy of group.copies ?? []) byId.set(copy.id, group);
  const named = (ids: readonly (string | undefined)[]) => ids.flatMap((id) => (id === undefined ? [] : (byId.get(id) ?? [])));
  const holdersOf = (thing: Thing) =>
    named([thing.on, ...(!("kind" in thing) ? [] : thing.kind === "carried" ? (thing.copies ?? []).map(({ on }) => on) : [thing.pinnedTo?.group, thing.kind === "turn" ? thing.drivenBy?.belt : undefined])]);
  const standsElsewhere = (group: PlayedGroup) => (group.kind === "carried" ? (group.copies ?? []).length > 0 : group.startsAt !== undefined && group.startsAt !== group.modelledAt);
  const { loops } = pinLoops(new Map(groups.flatMap((group) => (group.kind === "carried" ? [] : [[group.id, group] as const]))), new Set(steps.map(ownerOf)));
  // A set gives what is added to it while it is walked, so each walk goes to the end of every chain.
  const moves = new Set([...named(steps.map(ownerOf)), ...groups.filter(standsElsewhere)]);
  for (const thing of moves) {
    const takes = "kind" in thing && thing.kind !== "carried" && thing.carries !== undefined;
    for (const other of all) if (holdersOf(other).includes(thing) || (takes && "kind" in other && other.kind === "carried")) moves.add(other);
    for (const loop of loops) if (loop.driver === thing.id) for (const follower of named(loop.followers)) moves.add(follower);
  }
  const needed = new Set([...moves, ...named(steps.map((step) => (step.do === "pass" ? step.to : undefined)))]);
  for (const thing of needed) for (const holder of holdersOf(thing)) needed.add(holder);
  // A run that names no station stops at the next one ahead, so each of them counts.
  const places = steps.some((step) => step.do === "run" && step.to === undefined)
    ? stations.map(({ name }) => name)
    : [...steps.map((step) => (step.do === "run" ? step.to : step.do === "pass" ? step.at : undefined)), ...[...needed].flatMap((thing) => ("kind" in thing && thing.kind === "carried" ? (thing.copies ?? []).map(({ at }) => at) : []))];
  return { things: new Set([...needed].map(({ id }) => id)), stations: new Set(places.filter((name) => name !== undefined)) };
}

/**
 * `motion` with what the other cycles need (`neededBy`) and it lacks, as `before` had it. Kinora's proposal for one cycle may leave it
 * out. One whose parts move with something else now stays out: the two would pull at the same parts. `SavedMotion` then says which
 * cycle still needs it.
 */
export function keepNeeded(motion: MotionFile, before: Pick<MotionFile, "belts" | "groups" | "stations">, others: readonly Pick<Cycle, "steps">[]): MotionFile {
  const needed = others.map(({ steps }) => neededBy(before, steps));
  const has = new Set([...motion.belts, ...motion.groups].map(({ id }) => id));
  const taken = [...motion.belts, ...motion.groups].flatMap(({ parts }) => parts);
  const within = (part: string, other: string) => part === other || part.startsWith(`${other}/`);
  const lacks = <T extends Belt | Group>(list: readonly T[]) =>
    list.filter((thing) => needed.some(({ things }) => things.has(thing.id)) && !has.has(thing.id) && !thing.parts.some((part) => taken.some((other) => within(part, other) || within(other, part))));
  const stations = before.stations.filter(({ name }) => needed.some((found) => found.stations.has(name)) && !motion.stations.some((station) => station.name === name));
  return { ...motion, belts: [...motion.belts, ...lacks(before.belts)], groups: [...motion.groups, ...lacks(before.groups)], stations: [...motion.stations, ...stations] };
}

/** Proposal `id` merged into cycle `cycle` of `saved`, or the main one without it (`mergeProposal`), with what the other cycles need kept. */
export function mergeInCycle(saved: SavedMotion | null, cycle: string | undefined, id: string, proposal: Proposal): MotionFile {
  const was = saved ? (cycleOf(saved, cycle) ?? null) : null;
  const others = otherCycles(saved, cycle);
  const merged = mergeProposal(was, id, proposal, others.flatMap(({ steps }) => steps));
  return was && others.length > 0 ? keepNeeded(merged, was, others) : merged;
}

/** Kinora's newest proposal for cycle `cycle` of `saved` as the timeline plays it while it is not the one accepted, as `draftOf` gives it for one cycle alone. */
export function draftIn(saved: SavedMotion | null, cycle: string | undefined, newest: { id: string; proposal: Proposal; past?: boolean } | undefined): MotionFile | null {
  const accepted = saved && cycleOf(saved, cycle)?.fromProposal;
  return newest && !newest.past && newest.id !== accepted ? mergeInCycle(saved, cycle, newest.id, newest.proposal) : null;
}

/** One cycle that is another one in a newer motion.json: how it was and how it is. */
export type ChangedCycle = { id: string; was: MotionFile; now: MotionFile };
/** Each cycle that is in both `from` and `to` and not the same in them. What moves is every cycle's, so a change of that changes all of them. */
export const changedCycles = (from: SavedMotion, to: SavedMotion): ChangedCycle[] =>
  cyclesOf(to).flatMap(({ id }) => {
    const [was, now] = [cycleOf(from, id), cycleOf(to, id)!];
    return was && changesBetween(was, now).length > 0 ? [{ id, was, now }] : [];
  });

/**
 * The saves that make `from` into `to`, as undo and redo send them: first the changes of the list of cycles, then those of each cycle, with
 * the cycle as it is before them (`on`). What moves goes with the first cycle whose own steps change.
 */
export function savesBetween(from: SavedMotion, to: SavedMotion): { list: CyclesChange[]; cycles: { id: string; on: MotionFile; changes: MotionChange[] }[] } {
  const list = cyclesBetween(cyclesOf(from), cyclesOf(to));
  let now = list.length > 0 ? changeCycles(from, list)! : from;
  const cycles: { id: string; on: MotionFile; changes: MotionChange[] }[] = [];
  const ownChanged = ({ id }: Cycle) => JSON.stringify(cyclesOf(now).find((cycle) => cycle.id === id)) !== JSON.stringify(cyclesOf(to).find((cycle) => cycle.id === id));
  for (const { id } of cyclesOf(to).toSorted((a, b) => Number(ownChanged(b)) - Number(ownChanged(a)))) {
    const on = cycleOf(now, id)!;
    const changes = changesBetween(on, cycleOf(to, id)!);
    if (changes.length === 0) continue;
    cycles.push({ id, on, changes });
    now = putCycle(now, id, applyChanges(on, changes));
  }
  return { list, cycles };
}
