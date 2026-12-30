import { createHash, randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, open, rm } from "node:fs/promises";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { type ImportResult, type Revision, RevisionFile } from "@kinemate/schema";
import { ImportCancelledError, ModuleNotFoundError, NotAStepFileError, RevisionNotFoundError } from "./errors.ts";
import { readUnlessBroken } from "./fs/read-json.ts";
import { listRecords, moveToNextNumberedFolder, namesIn, type NumberedRecords, numbered, removeRecordLeftovers, withId } from "./fs/numbered-folders.ts";
import { LocalCopy } from "./local-copy.ts";
import { assertStillMine, type HeldLock, writeAsBuilder } from "./lock/lock.ts";
import { type Machine, newMark, readCurrent, settle, switchTo } from "./machine.ts";
import { type ModulePaths, modulePaths } from "./paths.ts";
import { HEADER_BYTES, stepProgram } from "./step-header.ts";

/** source/rev01/revision.json, source/rev02/revision.json, … */
const revisionsIn = (paths: ModulePaths): NumberedRecords => ({ parent: paths.source, prefix: "rev", width: 2, record: (id) => paths.revision(id).file });
/** An import writes here first, inside source/, so the last move stays on the same disk. */
const IMPORTING = ".importing-";
/** Every STEP file starts with this. Some programs put a UTF-8 byte order mark or blank lines before it. The worker has the same rule (`check_step`). */
const STEP_HEADER = "ISO-10303-21;";
const BEFORE_HEADER = /^(?:\xef\xbb\xbf)?[ \t\r\n]*/;

/** A STEP file on its way in: the name it had on its computer, and its bytes. */
export type IncomingFile = { name: string; body: AsyncIterable<Uint8Array> };

/**
 * Saves a STEP file into the module as the next revision: source/revNN/model.step and
 * revision.json. The file is streamed to disk, so a 2 GB file never sits in memory. On the way it also
 * writes a copy to this computer's own disk (`localPaths`), for the worker. When an earlier revision
 * holds the same file, it saves nothing in the workspace and says which one.
 *
 * The module goes to the new revision at once. With `waits`, it stays on the one it is on until
 * `updateRevision` puts it on the new one: then its work is carried over. A module's first file never waits.
 *
 * The whole revision is made in the import's own temporary folder and moved into place as the last
 * step. So a cancel or a failure only ever deletes that folder, never a revision: not even one a
 * teammate imported after this helper stopped building.
 *
 * The upload takes as long as it takes, and only then the module's list changes. That part runs in `inTurn`:
 * never beside a restore or an update, which changes the same files.
 *
 * Fails with `NotAStepFileError`, `LockLostError` or `ImportCancelledError`, and then nothing is
 * saved. A crash leaves only a temporary folder, which `removeImportLeftovers` deletes.
 */
export async function importStep(held: HeldLock, file: IncomingFile, signal?: AbortSignal, { waits = false, inTurn = (work) => work() }: { waits?: boolean; inTurn?: (work: () => Promise<ImportResult>) => Promise<ImportResult> } = {}): Promise<ImportResult> {
  const paths = modulePaths(held.root, held.moduleId);
  const temp = path.join(paths.source, `${IMPORTING}${randomUUID()}`);
  const local = new LocalCopy();
  try {
    // Not recursive: a module removed by someone else must not come back as an empty folder.
    await mkdir(temp).catch((error: NodeJS.ErrnoException) => {
      throw error.code === "ENOENT" ? new ModuleNotFoundError() : error;
    });
    const tempModel = path.join(temp, "model.step");
    const { bytes, sha256, program } = await copyChecked(file, tempModel, local, signal);
    await local.finish(sha256);

    return await inTurn(async () => {
      signal?.throwIfAborted();
      const revisions = await listRevisions(held.root, held.moduleId);
      const same = revisions.find((revision) => revision.sha256 === sha256);
      if (same) {
        // Importing a file it has already is putting the module back on it.
        if (!waits) await showRevision(held, same.id);
        return { kind: "same", revision: same };
      }

      const saved: RevisionFile = { format: 1, fileName: file.name, bytes, sha256, importedAt: new Date().toISOString(), importedBy: held.lock.builder, program, ...(waits && revisions.length > 0 && { waits }) };
      await writeAsBuilder(held, path.join(temp, "revision.json"), RevisionFile, saved);
      signal?.throwIfAborted();
      await assertStillMine(held);
      const made = await moveToNextNumberedFolder(temp, revisionsIn(paths));
      return { kind: "imported", revision: withId(made, saved) };
    });
  } catch (error) {
    await local.discard();
    throw signal?.aborted ? new ImportCancelledError() : error;
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}

/** Every revision of a module, newest first. A folder without revision.json is an unfinished import, so it is left out. */
export async function listRevisions(root: string, moduleId: string): Promise<Revision[]> {
  const paths = modulePaths(root, moduleId);
  const revisions = await listRecords(revisionsIn(paths), RevisionFile);
  // A revision imported before Kinemate saved the design program still has it in its STEP file's header.
  return Promise.all(revisions.map(async (revision) => (revision.program ? revision : { ...revision, program: await programIn(paths.revision(revision.id).model) })));
}

/** The design program named in the header of the STEP file at `file`, or undefined when it names none or can't be read. */
async function programIn(file: string): Promise<string | undefined> {
  try {
    const step = await open(file);
    try {
      const { buffer, bytesRead } = await step.read(Buffer.alloc(HEADER_BYTES), 0, HEADER_BYTES, 0);
      return stepProgram(buffer.subarray(0, bytesRead).toString("latin1"));
    } finally {
      await step.close();
    }
  } catch {
    return undefined;
  }
}

/** The newest revision that took the module over as it was imported, or null before the first import. */
async function newestShown(paths: ModulePaths): Promise<string | null> {
  const records = revisionsIn(paths);
  for (const { name } of numbered(await namesIn(records.parent), records)) {
    // A damaged one is there, as far as anyone can say.
    const saved = await readUnlessBroken(records.record(name), RevisionFile, { waits: undefined });
    if (saved && !saved.waits) return name;
  }
  return null;
}

/**
 * The STEP file the module is on, such as "rev02", or null before the first import: the one chosen
 * in current.json, as by a restore or an update, until a newer one is imported; else the newest that
 * doesn't wait for its update. A damaged current.json, or one that names a revision that is gone, counts as
 * no choice. One the disk can't read just now is not that: then this fails.
 */
export async function currentRevision(root: string, moduleId: string): Promise<string | null> {
  const paths = modulePaths(root, moduleId);
  const [chosen, newest] = await Promise.all([readCurrent(paths), newestShown(paths)]);
  if (!chosen || chosen.newest !== newest) return newest;
  return (await readUnlessBroken(paths.revision(chosen.revision).file, RevisionFile, "damaged")) ? chosen.revision : newest;
}

/**
 * Puts the module on revision `id`, for its builder, until a newer one is imported. A restore or an update
 * gives its `work`: with a `machine`, the motion, look and placement change with it, in one step (`switchTo`),
 * `pastProposal` is the newest proposal then, and `mark` names the switch, a new one when left out. Drafts and
 * open pages from before it count no more. Without `work`, as in a plain import, they do. Fails with `RevisionNotFoundError`, and with `LockLostError` when someone took over: then nothing changed.
 */
export async function showRevision(held: HeldLock, id: string, work?: { machine?: Machine; pastProposal?: string; mark?: string }): Promise<void> {
  const paths = modulePaths(held.root, held.moduleId);
  await settle(held);
  const newest = await newestShown(paths);
  if (!newest) throw new RevisionNotFoundError();
  const last = await readCurrent(paths);
  const [past, mark] = [work?.pastProposal ?? last?.pastProposal, work ? (work.mark ?? newMark()) : last?.mark];
  await switchTo(held, { revision: id, newest, ...(past && { pastProposal: past }), ...(mark && { mark }), ...(work?.machine && { machine: work.machine }) });
}

/** Deletes what cancelled or crashed imports left in a module. See `cleanLeftovers`. */
export const removeImportLeftovers = (paths: ModulePaths) => removeRecordLeftovers(revisionsIn(paths), IMPORTING);

/** Writes `file` to `target` and returns its size and SHA-256. Fails with `NotAStepFileError` as soon as the start is wrong. */
async function copyChecked(file: IncomingFile, target: string, local: LocalCopy, signal?: AbortSignal): Promise<{ bytes: number; sha256: string; program?: string }> {
  const hash = createHash("sha256");
  let bytes = 0;
  let start = Buffer.alloc(0);
  let known = false;
  /** Fails when `start` isn't how a STEP file starts, once it is long enough to tell. At the end of the file it always is. */
  const check = (atEnd: boolean) => {
    const text = start.toString("latin1").replace(BEFORE_HEADER, "");
    if (!atEnd && text.length < STEP_HEADER.length && start.length < HEADER_BYTES) return;
    if (!text.startsWith(STEP_HEADER)) throw new NotAStepFileError(file.name);
    known = true;
  };
  const checked = async function* (source: AsyncIterable<Uint8Array>) {
    for await (const chunk of source) {
      // The start is kept a little longer than the check needs: the header in it names the design program.
      if (start.length < HEADER_BYTES) {
        start = Buffer.concat([start, chunk.subarray(0, HEADER_BYTES - start.length)]);
        if (!known) check(false);
      }
      hash.update(chunk);
      bytes += chunk.length;
      await local.write(chunk);
      yield chunk;
    }
  };
  await pipeline(file.body, checked, createWriteStream(target, { flush: true }), { signal });
  // A file shorter than the header was never checked above.
  if (!known) check(true);
  return { bytes, sha256: hash.digest("hex"), program: stepProgram(start.toString("latin1")) };
}
