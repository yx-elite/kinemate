import { applyChanges, type MotionChange, MotionFile, motionFromProposal, ProposalFile } from "@kinemate/schema";
import { MotionChangeError, ProposalNotFoundError } from "./errors.ts";
import { readJson } from "./fs/read-json.ts";
import { writeJsonSafely } from "./fs/write-json-safely.ts";
import { assertStillMine, type HeldLock } from "./lock/lock.ts";
import { modulePaths } from "./paths.ts";

/** A module's motion.json, or null before a proposal was accepted. Anyone can read it. */
export async function readMotion(root: string, moduleId: string): Promise<MotionFile | null> {
  return (await readJson(modulePaths(root, moduleId).motion, MotionFile)) ?? null;
}

/** Saves the module's motion.json, for its builder. Fails with `LockLostError` when someone took over, and then nothing is written. */
export async function saveMotion(held: HeldLock, file: MotionFile): Promise<void> {
  await assertStillMine(held);
  await writeJsonSafely(modulePaths(held.root, held.moduleId).motion, MotionFile, file);
}

/**
 * Accepts everything proposal `id` found: its belts, groups and stations, and its draft cycle as
 * Kinora's steps, saved as the module's motion.json in place of the one before. Gives the saved file.
 */
export async function acceptProposal(held: HeldLock, id: string): Promise<MotionFile> {
  const found = await readJson(modulePaths(held.root, held.moduleId).proposal(id).file, ProposalFile);
  if (!found) throw new ProposalNotFoundError(id);
  const motion = motionFromProposal(id, found.proposal);
  await saveMotion(held, motion);
  return motion;
}

/**
 * Makes `changes` to the module's motion.json, yours or Kinora's, in one write, and gives the saved
 * file. Refuses them, saving nothing, before a proposal was accepted, and when the result doesn't
 * fit together, such as steps that wait in a loop.
 */
export async function changeMotion(held: HeldLock, changes: readonly MotionChange[]): Promise<MotionFile> {
  const motion = await readMotion(held.root, held.moduleId);
  if (!motion) throw new MotionChangeError("Accept what Kinora found before you change the motion.");
  let changed: unknown;
  try {
    changed = applyChanges(motion, changes);
  } catch (failure) {
    throw new MotionChangeError((failure as Error).message);
  }
  const checked = MotionFile.safeParse(changed);
  if (!checked.success) throw new MotionChangeError(checked.error.issues.map((issue) => issue.message).join(" "));
  await saveMotion(held, checked.data);
  return checked.data;
}
