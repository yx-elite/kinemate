import { randomUUID } from "node:crypto";
import { mkdir, rename, rm } from "node:fs/promises";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { NoteFile, type RestoreResult, type SaveResult, type Version, VersionFile, type VersionList } from "@kinemate/schema";
import { ModuleNotFoundError, NoSourceRevisionError, RevisionNotFoundError, VersionNotFoundError } from "./errors.ts";
import { exists } from "./fs/exists.ts";
import { listRecords, moveToNextNumberedFolder, type NumberedRecords, namesIn, numbered, removeUnfinished, withId } from "./fs/numbered-folders.ts";
import { readJson } from "./fs/read-json.ts";
import { retryWhileBusy } from "./fs/retry-while-busy.ts";
import { writeJsonSafely } from "./fs/write-json-safely.ts";
import { recordEvent } from "./history.ts";
import { assertStillMine, type HeldLock, removeAsBuilder, writeAsBuilder } from "./lock/lock.ts";
import { type Machine, readMachine, writeMachine, writeMachineCopy } from "./machine.ts";
import { machineFiles, type ModulePaths, modulePaths } from "./paths.ts";
import { newestProposal } from "./proposals.ts";
import { currentRevision, showRevision } from "./revisions.ts";

/** versions/v001/version.json, versions/v002/version.json, … */
export const versionsIn = (paths: ModulePaths): NumberedRecords => ({
  parent: paths.versions,
  prefix: "v",
  width: 3,
  record: (id) => paths.version(id).file,
  deleted: (id) => paths.version(id).deleted,
});

/** A save makes its version here first, inside versions/, so the last move stays on the same disk. */
const SAVING = ".saving-";

/**
 * Saves the module as it is now as the next version, with an optional `note`: the STEP file it is on,
 * and a copy of its motion, look and placement. When a version keeps the module just as it is now,
 * such as right after a save or a restore, it saves nothing and says which one. The version is made in a folder of its own and moved into place
 * as the last step, so a version is there whole or not at all. Fails with `NoSourceRevisionError`
 * before the first import, and with `LockLostError` when someone took over. Then nothing is saved.
 */
export async function saveVersion(held: HeldLock, note?: string): Promise<SaveResult> {
  const paths = modulePaths(held.root, held.moduleId);
  const revision = await currentRevision(held.root, held.moduleId);
  if (!revision) throw new NoSourceRevisionError();
  const machine = await readMachine(paths);
  const same = await versionLike(paths, await listVersions(held.root, held.moduleId), revision, machine);
  if (same) return { kind: "same", version: same };

  const saved: VersionFile = { format: 1, revision, savedAt: new Date().toISOString(), savedBy: held.lock.builder, full: true };
  const temp = path.join(paths.versions, `${SAVING}${randomUUID()}`);
  let id: string;
  try {
    await makeVersionsFolder(paths);
    await mkdir(temp);
    await writeMachineCopy(machineFiles(temp), machine);
    if (note) await writeJsonSafely(path.join(temp, "note.json"), NoteFile, { format: 1, note }, { makeFolder: false });
    await writeJsonSafely(path.join(temp, "version.json"), VersionFile, saved, { makeFolder: false });
    await assertStillMine(held);
    id = await moveToNextNumberedFolder(temp, versionsIn(paths));
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
  await recordEvent(held.root, held.moduleId, { kind: "save", by: held.lock.builder, version: id });
  return { kind: "saved", version: { ...withId(id, saved), ...(note ? { note } : {}) } };
}

/**
 * The newest of `versions` that keeps the module just as `machine` on `revision`. Only a full version
 * can. A version whose files can't be read is no match: it must not stop a save or the list.
 */
export async function versionLike(paths: ModulePaths, versions: Version[], revision: string, machine: Machine): Promise<Version | undefined> {
  for (const version of versions) {
    if (!version.full || version.revision !== revision) continue;
    const kept = await readMachine(paths.version(version.id)).catch(() => undefined);
    if (isDeepStrictEqual(kept, machine)) return version;
  }
  return undefined;
}

/** Makes versions/ when the module has none yet. Not recursive: a module someone removed must not come back as an empty folder. */
async function makeVersionsFolder(paths: ModulePaths): Promise<void> {
  try {
    await mkdir(paths.versions);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT") throw new ModuleNotFoundError();
    if (code !== "EEXIST") throw error;
  }
}

/**
 * Brings version `id` back, for the builder. The work as it is now is saved first, with the note
 * "Before restoring vNNN", unless a version keeps it already, so nothing is lost. Then the
 * version's motion, look and placement take the place of the module's, and the module is on the
 * STEP file the version was made from. The proposals so far are no draft any more. A version from before Kinemate kept those brings back only
 * its STEP file. Fails with `VersionNotFoundError`, `RevisionNotFoundError` when its STEP file is
 * gone, and `LockLostError`; a failure after the save first leaves that save, so the work from
 * before is always kept.
 */
export async function restoreVersion(held: HeldLock, id: string): Promise<RestoreResult> {
  const paths = modulePaths(held.root, held.moduleId);
  const restored = await findVersion(held.root, held.moduleId, id);
  if (!(await exists(paths.revision(restored.revision).file))) throw new RevisionNotFoundError();
  const before = await saveVersion(held, `Before restoring ${id}`);
  if (restored.full) await writeMachine(held, paths, await readMachine(paths.version(id)));
  // The proposals so far belong to the work from before, so none of them plays over the motion that is back.
  await showRevision(held, restored.revision, restored.full && (await newestProposal(paths)));
  await recordEvent(held.root, held.moduleId, { kind: "restore", by: held.lock.builder, version: id, before: before.version.id });
  return { before, restored };
}

/**
 * Gives version `id` the note `note`, or takes its note away (null), for the builder. The note is the
 * one part of a version that can change. Fails with `VersionNotFoundError` and `LockLostError`.
 */
export async function setVersionNote(held: HeldLock, id: string, note: string | null): Promise<Version> {
  const version = await findVersion(held.root, held.moduleId, id);
  const file = modulePaths(held.root, held.moduleId).version(id).note;
  if (note) await writeAsBuilder(held, file, NoteFile, { format: 1, note });
  else await removeAsBuilder(held, file);
  const { note: _, ...rest } = version;
  return note ? { ...rest, note } : rest;
}

/**
 * Deletes version `id`. Its version.json is renamed to deleted.json in one step, and its folder
 * stays, so its number is never used again. Fails with `VersionNotFoundError` when there is no such
 * version, and with `LockLostError` when someone took over.
 */
export async function deleteVersion(held: HeldLock, id: string): Promise<void> {
  const paths = modulePaths(held.root, held.moduleId);
  checkId(paths, id);
  await assertStillMine(held);
  try {
    await retryWhileBusy(() => rename(paths.version(id).file, paths.version(id).deleted));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") throw new VersionNotFoundError(id);
    throw error;
  }
  await recordEvent(held.root, held.moduleId, { kind: "delete-version", by: held.lock.builder, version: id });
}

/** Every version of a module, newest first, and which one keeps the module just as it is now (`live`), if any. Anyone can look. */
export async function versionList(root: string, moduleId: string): Promise<VersionList> {
  const paths = modulePaths(root, moduleId);
  const [versions, revision, machine] = await Promise.all([listVersions(root, moduleId), currentRevision(root, moduleId), readMachine(paths)]);
  const live = revision ? await versionLike(paths, versions, revision, machine) : undefined;
  return { versions, live: live?.id ?? null };
}

/** Every version of a module, newest first, each with its note. A folder without version.json is an unfinished save, so it is left out. */
export async function listVersions(root: string, moduleId: string): Promise<Version[]> {
  const paths = modulePaths(root, moduleId);
  const versions = await listRecords(versionsIn(paths), VersionFile);
  return Promise.all(
    versions.map(async (version) => {
      // A note that can't be read is no reason to hide its version.
      const note = (await readJson(paths.version(version.id).note, NoteFile).catch(() => undefined))?.note;
      return note ? { ...version, note } : version;
    }),
  );
}

/**
 * Version `id`, and how the machine moved, looked and stood when it was saved, for viewing it. A
 * version from before Kinemate kept those has no motion and nothing chosen. Anyone can look. Fails
 * with `VersionNotFoundError`.
 */
export async function readVersion(root: string, moduleId: string, id: string): Promise<{ version: Version; machine: Machine }> {
  const version = await findVersion(root, moduleId, id);
  return { version, machine: await readMachine(modulePaths(root, moduleId).version(id)) };
}

/** Version `id` of the module. Fails with `VersionNotFoundError` when there is none, or it was deleted. */
async function findVersion(root: string, moduleId: string, id: string): Promise<Version> {
  const paths = modulePaths(root, moduleId);
  checkId(paths, id);
  const found = (await exists(paths.version(id).file)) && (await listVersions(root, moduleId)).find((version) => version.id === id);
  if (!found) throw new VersionNotFoundError(id);
  return found;
}

/** The id comes from a web address: only a version's own folder name may reach the disk. */
function checkId(paths: ModulePaths, id: string): void {
  if (numbered([id], versionsIn(paths)).length === 0) throw new VersionNotFoundError(id);
}

/** Deletes what cancelled or crashed saves left in a module: their folders, and numbered folders without version.json. */
export async function removeVersionLeftovers(paths: ModulePaths): Promise<void> {
  const temps = (await namesIn(paths.versions)).filter((name) => name.startsWith(SAVING));
  await Promise.all([...temps.map((name) => rm(path.join(paths.versions, name), { recursive: true, force: true })), removeUnfinished(versionsIn(paths))]);
}
