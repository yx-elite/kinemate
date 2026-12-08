import { rename, rm } from "node:fs/promises";
import { isDeepStrictEqual } from "node:util";
import { type SaveResult, type Version, VersionFile } from "@kinemate/schema";
import { NoSourceRevisionError, VersionNotFoundError } from "./errors.ts";
import { createNextNumberedFolder, listRecords, type NumberedRecords, numbered, withId } from "./fs/numbered-folders.ts";
import { retryWhileBusy } from "./fs/retry-while-busy.ts";
import { writeJsonSafely } from "./fs/write-json-safely.ts";
import { assertStillMine, type HeldLock } from "./lock/lock.ts";
import { type ModulePaths, modulePaths } from "./paths.ts";
import { latestRevision } from "./revisions.ts";

/** versions/v001/version.json, versions/v002/version.json, … */
export const versionsIn = (paths: ModulePaths): NumberedRecords => ({
  parent: paths.versions,
  prefix: "v",
  width: 3,
  record: (id) => paths.version(id).file,
  deleted: (id) => paths.version(id).deleted,
});

/**
 * Saves the module as it is now as the next version, versions/vNNN/version.json, made from the
 * newest STEP file. When nothing changed since the newest version, it saves nothing and says which
 * one. Fails with `NoSourceRevisionError` before the first import, and with `LockLostError` when
 * someone took over. Then nothing is saved.
 */
export async function saveVersion(held: HeldLock): Promise<SaveResult> {
  const paths = modulePaths(held.root, held.moduleId);
  const revision = await latestRevision(held.root, held.moduleId);
  if (!revision) throw new NoSourceRevisionError();
  const saved: VersionFile = { format: 1, revision, savedAt: new Date().toISOString(), savedBy: held.lock.builder };
  const [newest] = await listVersions(held.root, held.moduleId);
  if (newest && isDeepStrictEqual(contentOf(newest), contentOf(saved))) return { kind: "same", version: newest };

  await assertStillMine(held);
  const id = await createNextNumberedFolder(versionsIn(paths));
  try {
    // Written last: a folder without version.json is not a version yet.
    await writeJsonSafely(paths.version(id).file, VersionFile, saved);
  } catch (error) {
    await rm(paths.version(id).folder, { recursive: true, force: true });
    throw error;
  }
  return { kind: "saved", version: withId(id, saved) };
}

/**
 * Deletes version `id`. Its version.json is renamed to deleted.json in one step, and its folder
 * stays, so its number is never used again. Fails with `VersionNotFoundError` when there is no such
 * version, and with `LockLostError` when someone took over.
 */
export async function deleteVersion(held: HeldLock, id: string): Promise<void> {
  const paths = modulePaths(held.root, held.moduleId);
  const records = versionsIn(paths);
  // The id comes from a web address: only a version's own folder name may reach the disk.
  if (numbered([id], records).length === 0) throw new VersionNotFoundError(id);
  await assertStillMine(held);
  try {
    await retryWhileBusy(() => rename(paths.version(id).file, paths.version(id).deleted));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") throw new VersionNotFoundError(id);
    throw error;
  }
}

/** Every version of a module, newest first. A folder without version.json is an unfinished save, so it is left out. */
export function listVersions(root: string, moduleId: string): Promise<Version[]> {
  return listRecords(versionsIn(modulePaths(root, moduleId)), VersionFile);
}

/** What a version keeps: everything but who saved it, when, and its number. Two versions with the same content are the same. */
function contentOf(version: Partial<Version & VersionFile>) {
  const { id: _id, format: _format, savedAt: _at, savedBy: _by, ...content } = version;
  return content;
}
