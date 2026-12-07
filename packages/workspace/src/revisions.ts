import { createHash, randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { type ImportResult, type Revision, RevisionFile } from "@kinemate/schema";
import { ImportCancelledError, ModuleNotFoundError, NotAStepFileError } from "./errors.ts";
import { createNextNumberedFolder, type Numbering, numbered } from "./fs/create-next-numbered-folder.ts";
import { readFolder } from "./fs/read-folder.ts";
import { readJson } from "./fs/read-json.ts";
import { retryWhileBusy } from "./fs/retry-while-busy.ts";
import { writeJsonSafely } from "./fs/write-json-safely.ts";
import { assertStillMine, type HeldLock } from "./lock/lock.ts";
import { modulePaths } from "./paths.ts";

const REVISIONS: Numbering = { prefix: "rev", width: 2 };
/** An import writes here first, inside source/, so the last move stays on the same disk. */
const IMPORTING = ".importing-";
/** Every STEP file starts with this. Some programs put a UTF-8 byte order mark before it. */
const STEP_HEADER = Buffer.from("ISO-10303-21;");
const BOM = Buffer.from([0xef, 0xbb, 0xbf]);

/** A STEP file on its way in: the name it had on its computer, and its bytes. */
export type IncomingFile = { name: string; body: AsyncIterable<Uint8Array> };

/**
 * Saves a STEP file into the module as the next revision: source/revNN/model.step and
 * revision.json. The file is streamed to disk, so a 2 GB file never sits in memory. When an earlier
 * revision holds the same file, it saves nothing and says which one.
 *
 * Fails with `NotAStepFileError`, `LockLostError` or `ImportCancelledError`, and then nothing is
 * saved. A crash leaves only a temporary folder, which `cleanLeftovers` deletes.
 */
export async function importStep(held: HeldLock, file: IncomingFile, signal?: AbortSignal): Promise<ImportResult> {
  const paths = modulePaths(held.root, held.moduleId);
  const temp = path.join(paths.source, `${IMPORTING}${randomUUID()}`);
  // The revision folder this import made. A failure deletes it again.
  let made: string | undefined;
  try {
    // Not recursive: a module removed by someone else must not come back as an empty folder.
    await mkdir(temp).catch((error: NodeJS.ErrnoException) => {
      throw error.code === "ENOENT" ? new ModuleNotFoundError() : error;
    });
    const tempModel = path.join(temp, "model.step");
    const { bytes, sha256 } = await copyChecked(file, tempModel, signal);

    const same = (await listRevisions(held.root, held.moduleId)).find((revision) => revision.sha256 === sha256);
    if (same) return { kind: "same", revision: same };

    await assertStillMine(held);
    made = await createNextNumberedFolder(paths.source, REVISIONS);
    const revision = paths.revision(made);
    const saved: RevisionFile = { format: 1, fileName: file.name, bytes, sha256, importedAt: new Date().toISOString(), importedBy: held.lock.builder };
    await retryWhileBusy(() => rename(tempModel, revision.model));
    // Written last: a folder without revision.json is not a revision yet.
    await writeJsonSafely(revision.file, RevisionFile, saved);
    return { kind: "imported", revision: toRevision(made, saved) };
  } catch (error) {
    if (made) await rm(paths.revision(made).folder, { recursive: true, force: true });
    throw signal?.aborted ? new ImportCancelledError() : error;
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}

/** Every revision of a module, newest first. A folder without revision.json is an unfinished import, so it is left out. */
export async function listRevisions(root: string, moduleId: string): Promise<Revision[]> {
  const paths = modulePaths(root, moduleId);
  const names = await namesIn(paths.source);
  const revisions = await Promise.all(
    numbered(names, REVISIONS).map(async ({ name }) => {
      const saved = await readJson(paths.revision(name).file, RevisionFile);
      return saved ? [toRevision(name, saved)] : [];
    }),
  );
  return revisions.flat();
}

/**
 * Deletes what cancelled or crashed imports left in a module. Only the builder imports, so call it
 * right after you become the builder: then no import of anyone else can still be running.
 */
export async function cleanLeftovers(held: HeldLock): Promise<void> {
  const paths = modulePaths(held.root, held.moduleId);
  const names = await namesIn(paths.source);
  // Only a revision.json that is surely missing makes a leftover. A drive that is slow to answer must never cost a revision.
  const unfinished = await Promise.all(numbered(names, REVISIONS).map(async ({ name }) => ((await isFinished(paths, name)) ? [] : [name])));
  const leftovers = [...names.filter((name) => name.startsWith(IMPORTING)), ...unfinished.flat()];
  await Promise.all(leftovers.map((name) => rm(path.join(paths.source, name), { recursive: true, force: true })));
}

/** The newest revision of a module, such as "rev02", or null before the first import. */
export async function latestRevision(root: string, moduleId: string): Promise<string | null> {
  const paths = modulePaths(root, moduleId);
  for (const { name } of numbered(await namesIn(paths.source), REVISIONS)) {
    if (await isFinished(paths, name)) return name;
  }
  return null;
}

/** True when the revision folder `name` has its revision.json. Fails, instead of guessing, when the disk can't say. */
async function isFinished(paths: ReturnType<typeof modulePaths>, name: string): Promise<boolean> {
  try {
    await stat(paths.revision(name).file);
    return true;
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT" || code === "ENOTDIR") return false;
    throw error;
  }
}

const namesIn = async (folder: string) => (await readFolder(folder)).map((entry) => entry.name);

function toRevision(id: string, { format: _, ...saved }: RevisionFile): Revision {
  return { id, ...saved };
}

/** Writes `file` to `target` and returns its size and SHA-256. Fails with `NotAStepFileError` as soon as the start is wrong. */
async function copyChecked(file: IncomingFile, target: string, signal?: AbortSignal): Promise<{ bytes: number; sha256: string }> {
  const hash = createHash("sha256");
  let bytes = 0;
  let start = Buffer.alloc(0);
  const isStep = () => {
    const text = start.subarray(0, BOM.length).equals(BOM) ? start.subarray(BOM.length) : start;
    return text.subarray(0, STEP_HEADER.length).equals(STEP_HEADER);
  };
  const checked = async function* (source: AsyncIterable<Uint8Array>) {
    for await (const chunk of source) {
      if (start.length < BOM.length + STEP_HEADER.length) {
        start = Buffer.concat([start, chunk]);
        if (start.length >= BOM.length + STEP_HEADER.length && !isStep()) throw new NotAStepFileError(file.name);
      }
      hash.update(chunk);
      bytes += chunk.length;
      yield chunk;
    }
  };
  await pipeline(file.body, checked, createWriteStream(target), { signal });
  // A file shorter than the header was never checked above.
  if (!isStep()) throw new NotAStepFileError(file.name);
  return { bytes, sha256: hash.digest("hex") };
}
