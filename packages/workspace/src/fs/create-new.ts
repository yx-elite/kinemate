import { mkdir, open, readFile, rm, rmdir } from "node:fs/promises";
import path from "node:path";
import { FolderNotFoundError, ModuleNotFoundError } from "../errors.ts";
import { retryWhileBusy } from "./retry-while-busy.ts";

/**
 * Makes one folder, only if nothing has its name yet, and writes its first file with `fill`. Returns false when it
 * already exists. Making a folder is all or nothing, so when two people try at the same moment, exactly one gets true.
 * When `fill` fails, such as on a full disk, the folder goes again, so its name stays free.
 */
export async function createNewFolder(folder: string, fill: () => Promise<void>): Promise<boolean> {
  if (!(await tryCreateFolder(folder))) return false;
  try {
    await fill();
  } catch (error) {
    // Only while it is empty: anything in it by now is someone else's.
    await retryWhileBusy(() => rmdir(folder)).catch(() => undefined);
    throw error;
  }
  return true;
}

/** Makes one folder, only if nothing has its name yet. Returns false when it already exists. */
export function tryCreateFolder(folder: string): Promise<boolean> {
  // Not recursive: an existing folder must fail, never be reused.
  return created(folder, () => mkdir(folder));
}

/** Makes `folder` in a module that has none yet. Not recursive: a module someone removed must not come back as an empty folder. */
export async function makeModuleFolder(folder: string): Promise<void> {
  try {
    await mkdir(folder);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT") throw new ModuleNotFoundError();
    if (code !== "EEXIST") throw error;
  }
}

/**
 * Makes one file with `text`, only if nothing has its name yet. Returns false when it already exists.
 * When two people try at the same moment, exactly one gets true. Others may read the new file as
 * empty for a moment, before `text` is in it. When `text` can't be written, such as on a full disk,
 * the file goes again, so its name stays free.
 */
export function createNewFile(file: string, text: string): Promise<boolean> {
  return created(file, async () => {
    // Windows answers "access denied" while an old file of the same name is still being deleted.
    const made = await retryWhileBusy(() => open(file, "wx"));
    try {
      await made.writeFile(text).finally(() => made.close());
    } catch (error) {
      await removeUnfilled(file, Buffer.from(text)).catch(() => undefined);
      throw error;
    }
  });
}

/** Deletes `file` when it holds only a first part of `text`. With anything else in it, someone else has put theirs in its place meanwhile. */
async function removeUnfilled(file: string, text: Buffer): Promise<void> {
  const left = await readFile(file);
  if (left.equals(text.subarray(0, left.length))) await rm(file);
}

async function created(target: string, make: () => Promise<unknown>): Promise<boolean> {
  try {
    await make();
    return true;
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "EEXIST") return false;
    if (code === "ENOENT" || code === "ENOTDIR") throw new FolderNotFoundError(path.dirname(target));
    throw error;
  }
}
