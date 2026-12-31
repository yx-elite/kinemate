import { applyChanges, EMPTY_MOTION, type MotionChange, MotionFile, mergeProposal, motionStamp, ProposalFile, problemsOf } from "@kinemate/schema";
import { asIs } from "@kinemate/words";
import { ModuleSwitchedError, MotionChangedError, MotionChangeError, ProposalNotFoundError } from "./errors.ts";
import { readJson } from "./fs/read-json.ts";
import { formatJson } from "./fs/write-json-safely.ts";
import { type HeldLock, writeAsBuilder, writeTextAsBuilder } from "./lock/lock.ts";
import { motionIn, settle } from "./machine.ts";
import { modulePaths } from "./paths.ts";
import { pastProposals } from "./proposals.ts";

/** A module's motion.json, or null before a proposal was accepted. Anyone can read it. */
export function readMotion(root: string, moduleId: string): Promise<MotionFile | null> {
  return motionIn(modulePaths(root, moduleId));
}

/** Saves the module's motion.json, for its builder. Fails with `LockLostError` when someone took over, and then nothing is written. */
export async function saveMotion(held: HeldLock, file: MotionFile): Promise<void> {
  await settle(held);
  await writeAsBuilder(held, modulePaths(held.root, held.moduleId).motion, MotionFile, file);
}

/**
 * The module's motion.json for a change made on the motion `madeOn` (`motionStamp`). Fails with
 * `MotionChangedError` when the file changed since, such as in another window. Without `madeOn`,
 * the change is made on the file as it is, as Kinora's are.
 */
async function motionToChange(held: HeldLock, madeOn: string | undefined): Promise<MotionFile | null> {
  const motion = await readMotion(held.root, held.moduleId);
  if (madeOn !== undefined && motionStamp(motion) !== madeOn) throw new MotionChangedError();
  return motion;
}

/**
 * Accepts everything proposal `id` found: its belts, groups and stations, and its cycle, saved as
 * the module's motion.json (`mergeProposal`). Steps it left as they were stay yours, and approved
 * steps hold. Gives the saved file. Fails with `ModuleSwitchedError` when it is no draft any more: it may name
 * parts of another STEP file.
 */
export async function acceptProposal(held: HeldLock, id: string, madeOn?: string): Promise<MotionFile> {
  const found = await readJson(modulePaths(held.root, held.moduleId).proposal(id).file, ProposalFile);
  if (!found) throw new ProposalNotFoundError(id);
  if ((await pastProposals(held.root, held.moduleId))({ ...found, id })) throw new ModuleSwitchedError();
  const motion = mergeProposal(await motionToChange(held, madeOn), id, found.proposal);
  await saveMotion(held, motion);
  return motion;
}

/**
 * Makes `changes` to the module's motion.json, yours or Kinora's, in one write, and gives the saved
 * file. Before there is one, the changes start from nothing: steps taken one by one from Kinora's
 * first draft. Refuses them, saving nothing, when the result doesn't fit together, such as steps
 * that wait in a loop, or when they were made on an older copy of the file (`madeOn`).
 */
export async function changeMotion(held: HeldLock, changes: readonly MotionChange[], madeOn?: string): Promise<MotionFile> {
  const motion = (await motionToChange(held, madeOn)) ?? EMPTY_MOTION;
  let changed: unknown;
  try {
    changed = applyChanges(motion, changes);
  } catch (failure) {
    throw new MotionChangeError(asIs((failure as Error).message));
  }
  const checked = MotionFile.safeParse(changed);
  if (!checked.success) throw new MotionChangeError(problemsOf(checked.error));
  await settle(held);
  await writeTextAsBuilder(held, modulePaths(held.root, held.moduleId).motion, MotionFile, formatJson(checked.data));
  return checked.data;
}
