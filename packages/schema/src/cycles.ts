import { type Said, say } from "@kinemate/words";
import { z } from "zod";
import { MotionStep } from "./ai-run.ts";
import { UpdateQuestion } from "./keep-work.ts";
import { MotionFile, motionProblems, Seconds } from "./motion.ts";
import { addProblem } from "./said.ts";

// A module's motion.json: what moves, and one cycle or several. Several cycles, such as Normal and Reject, share the
// belts, groups and stations, and each has its own steps and target. Everything that plays, edits or measures a
// motion works on one cycle, a `MotionFile`: `cycleOf` takes it out of the file and `putCycle` puts it back. They are
// the one place that knows how the cycles lie in the file, so no change of one cycle can lose another.
// See "Several cycles" in docs/motion.md.

/** The id of the cycle a module starts with, and of the one cycle of a file of format 1. */
export const FIRST_CYCLE = "c1";
/** The most cycles a module keeps, and the longest name of one. */
export const CYCLES_MAX = 20;
export const CYCLE_NAME_MAX = 40;

/** What names a cycle as long as it is there, also when it gets another name or place. An id is never used again. */
export const CycleId = z.string().regex(/^[a-z0-9][a-z0-9-]*$/).max(40);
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
