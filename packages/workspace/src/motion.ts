import { MotionFile, motionFromProposal, ProposalFile } from "@kinemate/schema";
import { ProposalNotFoundError } from "./errors.ts";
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
