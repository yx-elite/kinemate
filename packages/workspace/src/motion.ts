import { MotionFile } from "@kinemate/schema";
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
