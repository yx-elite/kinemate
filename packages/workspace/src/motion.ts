import { applyChanges, changeCycles, cycleOf, cycleOfProposal, type CyclesChange, cyclesOf, EMPTY_MOTION, keptTours, mainCycle, type MotionChange, type MotionFile, mergeInCycle, motionStamp, ProposalFile, problemsOf, putCycle, sameContents, SavedMotion } from "@kinemate/schema";
import { asIs } from "@kinemate/words";
import { CycleNotFoundError, ModuleSwitchedError, MotionChangedError, MotionChangeError, ProposalNotFoundError } from "./errors.ts";
import { readJson } from "./fs/read-json.ts";
import { formatJson } from "./fs/write-json-safely.ts";
import { type HeldLock, writeTextAsBuilder } from "./lock/lock.ts";
import { changeLook, readLook } from "./look.ts";
import { motionIn, settle } from "./machine.ts";
import { modulePaths } from "./paths.ts";
import { pastProposals } from "./proposals.ts";

/** A module's whole motion.json, with every cycle, or null before a proposal was accepted. Anyone can read it. */
export const readCycles = (root: string, moduleId: string): Promise<SavedMotion | null> => motionIn(modulePaths(root, moduleId));

/** The motion of one of a module's cycles, or of its main one without `cycle`. Null before a proposal was accepted. Fails with `CycleNotFoundError`. */
export const readMotion = async (root: string, moduleId: string, cycle?: string): Promise<MotionFile | null> => cycleIn(await readCycles(root, moduleId), cycle);

/** Cycle `id` of a motion.json, the main one without `id`, or null for no file. Fails with `CycleNotFoundError`. Without a file there is only the one cycle a module starts with, and it has nothing yet. */
export function cycleIn(saved: SavedMotion | null, id: string | undefined): MotionFile | null {
  if (id === undefined) return mainCycle(saved);
  const motion = cycleOf(saved ?? EMPTY_MOTION, id);
  if (!motion) throw new CycleNotFoundError();
  return saved && motion;
}

/**
 * Changes one cycle of the module's motion.json, for its builder: `change` gets the motion of `cycle` and hands back
 * what to save, and the other cycles stay as they are. Gives that cycle as it was saved. Every change of a motion goes
 * through here, and a restore, an update to a newer STEP file and a switch back to a checkpoint write the whole file (`switchTo`).
 * Fails with `LockLostError` when someone took over, with `CycleNotFoundError`, with `MotionChangeError` when the
 * result doesn't fit together, also in another cycle, which needs the same belts and groups, and with `MotionChangedError`
 * when the cycle changed since `madeOn` (`motionStamp`), such as in another window. Then nothing is written.
 * Without `madeOn`, the change is made on the file as it is, as Kinora's are.
 */
async function changeCycle(held: HeldLock, { cycle, madeOn }: MadeOn, change: (motion: MotionFile | null, saved: SavedMotion | null) => MotionFile): Promise<MotionFile> {
  const saved = await readCycles(held.root, held.moduleId);
  const motion = cycleIn(saved, cycle);
  if (madeOn !== undefined && motionStamp(motion) !== madeOn) throw new MotionChangedError();
  return cycleIn(await write(held, putCycle(saved, cycle, change(motion, saved))), cycle)!;
}

/** Writes the whole motion.json once it fits together, and gives it as it was saved. */
async function write(held: HeldLock, motion: SavedMotion): Promise<SavedMotion> {
  const checked = SavedMotion.safeParse(motion);
  if (!checked.success) throw new MotionChangeError(problemsOf(checked.error));
  await settle(held);
  await writeTextAsBuilder(held, modulePaths(held.root, held.moduleId).motion, SavedMotion, formatJson(checked.data));
  return checked.data;
}

/**
 * Adds, removes, names and orders the module's cycles, in one write, for its builder, and gives the motion.json as it is then (`changeCycles`).
 * No step of any cycle changes but by `edits`, the changes of single cycles that belong to it, such as in an undo. The tours of a cycle go and come with it: they lie in look.json, which is written after motion.json. Until
 * then a tour of a cycle that is gone shows nowhere. Fails with `LockLostError` when someone took over, with `CycleNotFoundError`, with `MotionChangeError`
 * when the list doesn't fit, such as a cycle with steps for a group that is gone, and with `MotionChangedError` when a cycle of `edits`
 * is not as it was there. Then nothing is written.
 */
export async function changeCycleList(held: HeldLock, changes: readonly CyclesChange[], edits: readonly CycleEdit[] = []): Promise<SavedMotion> {
  const before = await readCycles(held.root, held.moduleId);
  const listed = changes.length > 0 ? changeCycles(before, changes) : (before ?? EMPTY_MOTION);
  if (!listed) throw new CycleNotFoundError();
  const motion = edits.reduce<SavedMotion>((now, { cycle, on, changes }) => {
    const was = cycleIn(now, cycle);
    if (motionStamp(was) !== on) throw new MotionChangedError();
    return putCycle(now, cycle, changed(was, changes));
  }, listed);
  const saved = await write(held, motion);
  const there = cyclesOf(saved).map(({ id }) => id);
  const back = changes.flatMap((change) => (change.change === "add" ? (change.tours ?? []).map((tour) => ({ ...tour, cycle: change.cycle.id })) : []));
  const { tours } = await readLook(held.root, held.moduleId);
  const ids = new Set(back.map(({ id }) => id));
  const next = [...(tours ?? []).filter(({ id }) => !ids.has(id)), ...back];
  if (!sameContents(tours, keptTours(next, there))) await changeLook(held, (look) => ({ ...look, tours: next }));
  return saved;
}

/** Changes of one cycle among others, each made on the file as the ones before it leave it: on that motion of the cycle (`motionStamp`). */
export type CycleEdit = { cycle: string; on: string; changes: readonly MotionChange[] };

/** The cycle a change is for, the main one without `cycle`, and the motion its page showed (`motionStamp`). */
export type MadeOn = { cycle?: string; madeOn?: string };

/** Saves `motion` as one cycle of the module, for its builder (see `changeCycle`). */
export const saveMotion = (held: HeldLock, motion: MotionFile, on: MadeOn = {}): Promise<MotionFile> => changeCycle(held, on, () => motion);

/**
 * Accepts everything proposal `id` found: its belts, groups and stations, and its cycle, saved in
 * the module's motion.json (`mergeProposal`). Steps it left as they were stay yours, and approved
 * steps hold. It goes into the cycle it was made for. Gives that cycle as it was saved. Fails with `ModuleSwitchedError` when it is no draft any more: it may name
 * parts of another STEP file. Fails as `changeCycle` does too.
 */
export async function acceptProposal(held: HeldLock, id: string, { madeOn }: Pick<MadeOn, "madeOn"> = {}): Promise<MotionFile> {
  const found = await readJson(modulePaths(held.root, held.moduleId).proposal(id).file, ProposalFile);
  if (!found) throw new ProposalNotFoundError(id);
  if ((await pastProposals(held.root, held.moduleId))({ ...found, id })) throw new ModuleSwitchedError();
  const cycle = cycleOfProposal(found);
  return changeCycle(held, { cycle, madeOn }, (_, saved) => mergeInCycle(saved, cycle, id, found.proposal));
}

/**
 * Makes `changes` to one cycle of the module, yours or Kinora's, in one write, and gives the saved
 * motion. Before there is one, the changes start from nothing: steps taken one by one from Kinora's
 * first draft. Refuses them, saving nothing, when the result doesn't fit together, such as steps
 * that wait in a loop (see `changeCycle`).
 */
export const changeMotion = (held: HeldLock, changes: readonly MotionChange[], on: MadeOn = {}): Promise<MotionFile> => changeCycle(held, on, (motion) => changed(motion, changes));

function changed(motion: MotionFile | null, changes: readonly MotionChange[]): MotionFile {
  try {
    return applyChanges(motion ?? EMPTY_MOTION, changes);
  } catch (failure) {
    throw new MotionChangeError(asIs((failure as Error).message));
  }
}

/** Makes the changes of each cycle in `all`, by its id, in one write: all of them or none. Gives the whole motion.json as it is then. Fails as `changeMotion` does. */
export async function changeMotions(held: HeldLock, all: ReadonlyMap<string, readonly MotionChange[]>): Promise<SavedMotion | null> {
  const saved = await readCycles(held.root, held.moduleId);
  const changes = [...all].filter(([, changes]) => changes.length > 0);
  if (changes.length === 0) return saved;
  return write(held, changes.reduce<SavedMotion | null>((file, [cycle, changes]) => putCycle(file, cycle, changed(cycleIn(file, cycle), changes)), saved)!);
}
