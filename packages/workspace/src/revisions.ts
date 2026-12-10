import { createHash, randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, open, rename, rm } from "node:fs/promises";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { type ImportResult, type Revision, RevisionFile } from "@kinemate/schema";
import { ImportCancelledError, ModuleNotFoundError, NotAStepFileError } from "./errors.ts";
import { createNextNumberedFolder, listRecords, type NumberedRecords, namesIn, newestRecord, removeUnfinished, withId } from "./fs/numbered-folders.ts";
import { retryWhileBusy } from "./fs/retry-while-busy.ts";
import { writeJsonSafely } from "./fs/write-json-safely.ts";
import { LocalCopy } from "./local-copy.ts";
import { assertStillMine, type HeldLock } from "./lock/lock.ts";
import { type ModulePaths, modulePaths } from "./paths.ts";
import { HEADER_BYTES, stepProgram } from "./step-header.ts";

/** source/rev01/revision.json, source/rev02/revision.json, … */
const revisionsIn = (paths: ModulePaths): NumberedRecords => ({ parent: paths.source, prefix: "rev", width: 2, record: (id) => paths.revision(id).file });
/** An import writes here first, inside source/, so the last move stays on the same disk. */
const IMPORTING = ".importing-";
/** Every STEP file starts with this. Some programs put a UTF-8 byte order mark before it. */
const STEP_HEADER = Buffer.from("ISO-10303-21;");
const BOM = Buffer.from([0xef, 0xbb, 0xbf]);

/** A STEP file on its way in: the name it had on its computer, and its bytes. */
export type IncomingFile = { name: string; body: AsyncIterable<Uint8Array> };

/**
 * Saves a STEP file into the module as the next revision: source/revNN/model.step and
 * revision.json. The file is streamed to disk, so a 2 GB file never sits in memory. On the way it also
 * writes a copy to this computer's own disk (`localPaths`), for the worker. When an earlier revision
 * holds the same file, it saves nothing in the workspace and says which one.
 *
 * Fails with `NotAStepFileError`, `LockLostError` or `ImportCancelledError`, and then nothing is
 * saved. A crash leaves only a temporary folder, which `removeImportLeftovers` deletes.
 */
export async function importStep(held: HeldLock, file: IncomingFile, signal?: AbortSignal): Promise<ImportResult> {
  const paths = modulePaths(held.root, held.moduleId);
  const temp = path.join(paths.source, `${IMPORTING}${randomUUID()}`);
  // The revision folder this import made. A failure deletes it again.
  let made: string | undefined;
  const local = new LocalCopy();
  try {
    // Not recursive: a module removed by someone else must not come back as an empty folder.
    await mkdir(temp).catch((error: NodeJS.ErrnoException) => {
      throw error.code === "ENOENT" ? new ModuleNotFoundError() : error;
    });
    const tempModel = path.join(temp, "model.step");
    const { bytes, sha256, program } = await copyChecked(file, tempModel, local, signal);
    await local.finish(sha256);

    const same = (await listRevisions(held.root, held.moduleId)).find((revision) => revision.sha256 === sha256);
    if (same) return { kind: "same", revision: same };

    await assertStillMine(held);
    made = await createNextNumberedFolder(revisionsIn(paths));
    const revision = paths.revision(made);
    const saved: RevisionFile = { format: 1, fileName: file.name, bytes, sha256, importedAt: new Date().toISOString(), importedBy: held.lock.builder, program };
    await retryWhileBusy(() => rename(tempModel, revision.model));
    // Written last: a folder without revision.json is not a revision yet.
    await writeJsonSafely(revision.file, RevisionFile, saved);
    return { kind: "imported", revision: withId(made, saved) };
  } catch (error) {
    await local.discard();
    if (made) await rm(paths.revision(made).folder, { recursive: true, force: true });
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

/** The newest revision of a module, such as "rev02", or null before the first import. */
export function latestRevision(root: string, moduleId: string): Promise<string | null> {
  return newestRecord(revisionsIn(modulePaths(root, moduleId)));
}

/** Deletes what cancelled or crashed imports left in a module. See `cleanLeftovers`. */
export async function removeImportLeftovers(paths: ModulePaths): Promise<void> {
  const temps = (await namesIn(paths.source)).filter((name) => name.startsWith(IMPORTING));
  await Promise.all([...temps.map((name) => rm(path.join(paths.source, name), { recursive: true, force: true })), removeUnfinished(revisionsIn(paths))]);
}

/** Writes `file` to `target` and returns its size and SHA-256. Fails with `NotAStepFileError` as soon as the start is wrong. */
async function copyChecked(file: IncomingFile, target: string, local: LocalCopy, signal?: AbortSignal): Promise<{ bytes: number; sha256: string; program?: string }> {
  const hash = createHash("sha256");
  let bytes = 0;
  let start = Buffer.alloc(0);
  const isStep = () => {
    const text = start.subarray(0, BOM.length).equals(BOM) ? start.subarray(BOM.length) : start;
    return text.subarray(0, STEP_HEADER.length).equals(STEP_HEADER);
  };
  const checked = async function* (source: AsyncIterable<Uint8Array>) {
    for await (const chunk of source) {
      // The start is kept a little longer than the check needs: the header in it names the design program.
      if (start.length < HEADER_BYTES) {
        const checkedBefore = start.length >= BOM.length + STEP_HEADER.length;
        start = Buffer.concat([start, chunk.subarray(0, HEADER_BYTES - start.length)]);
        if (!checkedBefore && start.length >= BOM.length + STEP_HEADER.length && !isStep()) throw new NotAStepFileError(file.name);
      }
      hash.update(chunk);
      bytes += chunk.length;
      await local.write(chunk);
      yield chunk;
    }
  };
  await pipeline(file.body, checked, createWriteStream(target), { signal });
  // A file shorter than the header was never checked above.
  if (!isStep()) throw new NotAStepFileError(file.name);
  return { bytes, sha256: hash.digest("hex"), program: stepProgram(start.toString("latin1")) };
}
