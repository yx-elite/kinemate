import { rm } from "node:fs/promises";
import { type Version, VersionFile } from "@kinemate/schema";
import { NoSourceRevisionError } from "./errors.ts";
import { createNextNumberedFolder, listRecords, type NumberedRecords, withId } from "./fs/numbered-folders.ts";
import { writeJsonSafely } from "./fs/write-json-safely.ts";
import { assertStillMine, type HeldLock } from "./lock/lock.ts";
import { type ModulePaths, modulePaths } from "./paths.ts";
import { latestRevision } from "./revisions.ts";

/** versions/v001/version.json, versions/v002/version.json, … */
export const versionsIn = (paths: ModulePaths): NumberedRecords => ({ parent: paths.versions, prefix: "v", width: 3, record: (id) => paths.version(id).file });

/**
 * Saves the module as it is now as the next version, versions/vNNN/version.json, made from the
 * newest STEP file. Fails with `NoSourceRevisionError` before the first import, and with
 * `LockLostError` when someone took over. Then nothing is saved.
 */
export async function saveVersion(held: HeldLock): Promise<Version> {
  const paths = modulePaths(held.root, held.moduleId);
  const revision = await latestRevision(held.root, held.moduleId);
  if (!revision) throw new NoSourceRevisionError();
  await assertStillMine(held);
  const id = await createNextNumberedFolder(versionsIn(paths));
  const saved: VersionFile = { format: 1, revision, savedAt: new Date().toISOString(), savedBy: held.lock.builder };
  try {
    // Written last: a folder without version.json is not a version yet.
    await writeJsonSafely(paths.version(id).file, VersionFile, saved);
  } catch (error) {
    await rm(paths.version(id).folder, { recursive: true, force: true });
    throw error;
  }
  return withId(id, saved);
}

/** Every version of a module, newest first. A folder without version.json is an unfinished save, so it is left out. */
export function listVersions(root: string, moduleId: string): Promise<Version[]> {
  return listRecords(versionsIn(modulePaths(root, moduleId)), VersionFile);
}
