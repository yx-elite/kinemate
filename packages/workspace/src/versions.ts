import { randomUUID } from "node:crypto";
import { mkdir, rename, rm } from "node:fs/promises";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { type BrokenVersion, LookFile, NoteFile, OldLookFile, PlacementFile, type RestoreResult, SavedMotion, type SaveResult, type Version, VersionFile, type VersionList } from "@kinemate/schema";
import { NoSourceRevisionError, RevisionNotFoundError, VersionNotFoundError } from "./errors.ts";
import { makeModuleFolder } from "./fs/create-new.ts";
import { exists } from "./fs/exists.ts";
import { listRecords, moveToNextNumberedFolder, numbered, removeRecordLeftovers, withId } from "./fs/numbered-folders.ts";
import { assertNotNewer, parseJsonText, readJson, readJsonText } from "./fs/read-json.ts";
import { retryWhileBusy } from "./fs/retry-while-busy.ts";
import { formatJson, writeJsonSafely } from "./fs/write-json-safely.ts";
import { recordEvent } from "./history.ts";
import { assertStillMine, type HeldLock, removeAsBuilder, writeAsBuilder } from "./lock/lock.ts";
import { type Machine, readMachine, writeMachineCopy } from "./machine.ts";
import { unlessNewer } from "./newer.ts";
import { machineFiles, type ModulePaths, modulePaths } from "./paths.ts";
import { newestProposal } from "./proposals.ts";
import { versionsIn } from "./records.ts";
import { currentRevision, showRevision } from "./revisions.ts";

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
    await makeModuleFolder(paths.versions);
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

/** Reads a file as UTF-8 text within the JSON size limit, or null when missing. */
const readTextOrNull = async (file: string): Promise<string | null> => (await readJsonText(file)) ?? null;

/** How many older candidate versions `versionLike` checks at once after checking the newest alone. */
const VERSION_CHECK_BATCH = 4;

/**
 * The newest of `versions` that keeps the module just as `machine` on `revision`. Only a full version
 * can. A version whose files can't be read is no match: it must not stop a save or the list.
 * Checks the newest candidate alone first (the usual hit right after a save or restore), then older
 * candidates in parallel batches. Each version's files are read at most once: equal formatted JSON
 * bytes are a fast-path "yes" (skipping Zod parsing), and unequal bytes parse the text already read.
 */
export async function versionLike(paths: ModulePaths, versions: Version[], revision: string, machine: Machine): Promise<Version | undefined> {
  const candidates = versions.filter((version) => version.full && version.revision === revision);
  if (candidates.length === 0) return undefined;
  const expected = {
    motion: machine.motion ? formatJson(machine.motion) : null,
    look: formatJson(machine.look),
    placement: formatJson(machine.placement),
  };
  const matches = async (version: Version): Promise<boolean> => {
    const files = paths.version(version.id);
    try {
      const [motionText, lookText, placementText] = await Promise.all([readTextOrNull(files.motion), readTextOrNull(files.look), readTextOrNull(files.placement)]);
      if (motionText === expected.motion && lookText === expected.look && placementText === expected.placement) return true;
      const motion = motionText === null ? null : motionText === expected.motion ? machine.motion : parseJsonText(files.motion, SavedMotion, motionText);
      const look = lookText === null ? ({ format: 1 } as const) : lookText === expected.look ? machine.look : parseJsonText(files.look, LookFile, lookText);
      let placement: Machine["placement"];
      if (placementText === expected.placement) placement = machine.placement;
      else if (placementText !== null) placement = parseJsonText(files.placement, PlacementFile, placementText);
      else {
        const old = lookText === null ? undefined : parseJsonText(files.look, OldLookFile, lookText);
        placement = old?.up ? { format: 1, up: old.up } : { format: 1 };
      }
      return isDeepStrictEqual({ motion, look, placement }, machine);
    } catch {
      return false;
    }
  };
  if (await matches(candidates[0])) return candidates[0];
  for (let i = 1; i < candidates.length; i += VERSION_CHECK_BATCH) {
    const batch = candidates.slice(i, i + VERSION_CHECK_BATCH);
    const results = await Promise.all(batch.map(matches));
    const hit = results.indexOf(true);
    if (hit !== -1) return batch[hit];
  }
  return undefined;
}

/**
 * Brings version `id` back, for the builder. The work as it is now is saved first, with the note
 * "Before restoring vNNN", unless a version keeps it already, so nothing is lost. Then the
 * version's motion, look and placement take the place of the module's, in one step with the
 * STEP file the version was made from. The proposals so far are no draft any more. A version from before Kinemate kept those brings back only
 * its STEP file. Fails with `VersionNotFoundError`, `RevisionNotFoundError` when its STEP file is
 * gone, and `LockLostError`; a failure after the save first leaves that save, so the work from
 * before is always kept.
 */
export async function restoreVersion(held: HeldLock, id: string): Promise<RestoreResult> {
  const paths = modulePaths(held.root, held.moduleId);
  const restored = await findVersion(held.root, held.moduleId, id);
  // One a newer Kinemate saved would come back without what is new in it.
  const kept = paths.version(id);
  await Promise.all([assertNotNewer(kept.file, VersionFile), assertNotNewer(kept.motion, SavedMotion), assertNotNewer(kept.look, LookFile), assertNotNewer(kept.placement, PlacementFile)]);
  if (!(await exists(paths.revision(restored.revision).file))) throw new RevisionNotFoundError();
  const before = await saveVersion(held, `Before restoring ${id}`);
  // The proposals so far belong to the work from before, so none of them plays over the motion that is back.
  await showRevision(held, restored.revision, restored.full ? { machine: await readMachine(paths.version(id)), pastProposal: await newestProposal(paths) } : {});
  await recordEvent(held.root, held.moduleId, { kind: "restore", by: held.lock.builder, version: id, before: before.version.id });
  return { before, restored };
}

/**
 * Puts the module on revision `id`, for the builder, with its work carried over: `carry` gets its motion,
 * look and placement and hands back the ones for the new revision. The work as it is now is saved first,
 * with the note "Before revNN", unless a version keeps it already, so a restore brings it all back. All of
 * it changes in one step, or nothing does. The proposals so far are no draft any more: they name the parts
 * of the older revision. Gives the version that keeps the work from before. Fails with
 * `RevisionNotFoundError`, `LockLostError` and whatever `carry` throws; only that save is left then.
 */
export async function updateRevision(held: HeldLock, id: string, carry: (machine: Machine) => Machine): Promise<SaveResult> {
  const paths = modulePaths(held.root, held.moduleId);
  if (!(await exists(paths.revision(id).file))) throw new RevisionNotFoundError();
  const machine = carry(await readMachine(paths));
  const before = await saveVersion(held, `Before ${id}`);
  await showRevision(held, id, { machine, pastProposal: await newestProposal(paths) });
  return before;
}

/**
 * Gives version `id` the note `note`, or takes its note away (null), for the builder. The note is the
 * one part of a version that can change. Fails with `VersionNotFoundError` and `LockLostError`.
 */
export async function setVersionNote(held: HeldLock, id: string, note: string | null): Promise<Version> {
  const version = await findVersion(held.root, held.moduleId, id);
  const file = modulePaths(held.root, held.moduleId).version(id).note;
  if (note) await writeAsBuilder(held, file, NoteFile, { format: 1, note });
  else await removeAsBuilder(held, file, NoteFile);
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
  await assertNotNewer(paths.version(id).file, VersionFile);
  try {
    await retryWhileBusy(() => rename(paths.version(id).file, paths.version(id).deleted));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") throw new VersionNotFoundError(id);
    throw error;
  }
  await recordEvent(held.root, held.moduleId, { kind: "delete-version", by: held.lock.builder, version: id });
}

/** Every version of a module, newest first, the ones that can't be read (`broken`), and which one keeps the module just as it is now (`live`), if any. Anyone can look. */
export async function versionList(root: string, moduleId: string): Promise<VersionList> {
  const paths = modulePaths(root, moduleId);
  const broken: BrokenVersion[] = [];
  const [versions, revision, machine] = await Promise.all([listVersions(root, moduleId, broken), currentRevision(root, moduleId), unlessNewer(readMachine(paths), null)]);
  const live = revision && machine ? await versionLike(paths, versions, revision, machine) : undefined;
  return { versions, broken, live: live?.id ?? null };
}

/**
 * Every version of a module, newest first, each with its note. A folder without version.json is an unfinished save, so
 * it is left out. One that can't be read never hides the others: it is left out too, and added to `broken`.
 */
export async function listVersions(root: string, moduleId: string, broken: BrokenVersion[] = []): Promise<Version[]> {
  const paths = modulePaths(root, moduleId);
  const versions = await listRecords(versionsIn(paths), VersionFile, (id, error) => broken.push({ id, problem: error.message }));
  return Promise.all(versions.map((version) => withNote(paths, version)));
}

/** `version` with its note, if it has one. A note that can't be read is no reason to hide its version. */
async function withNote(paths: ModulePaths, version: Version): Promise<Version> {
  const note = (await readJson(paths.version(version.id).note, NoteFile).catch(() => undefined))?.note;
  return note ? { ...version, note } : version;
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

/** Version `id` of the module. Fails with `VersionNotFoundError` when there is none, or it was deleted, and says why when it can't be read. */
async function findVersion(root: string, moduleId: string, id: string): Promise<Version> {
  const paths = modulePaths(root, moduleId);
  checkId(paths, id);
  const found = await readJson(paths.version(id).file, VersionFile);
  if (!found) throw new VersionNotFoundError(id);
  return withNote(paths, withId(id, found));
}

/** The id comes from a web address: only a version's own folder name may reach the disk. */
function checkId(paths: ModulePaths, id: string): void {
  if (numbered([id], versionsIn(paths)).length === 0) throw new VersionNotFoundError(id);
}

/** Deletes what cancelled or crashed saves left in a module: their folders, and numbered folders without version.json. */
export const removeVersionLeftovers = (paths: ModulePaths) => removeRecordLeftovers(versionsIn(paths), SAVING);
