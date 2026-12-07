import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { FolderNotFoundError, type KinemateError } from "../errors.ts";
import { retryWhileBusy } from "./retry-while-busy.ts";

/**
 * Makes one folder, only if nothing has its name yet. Making a folder is all or nothing, so when two
 * people try at the same moment, exactly one wins and the other gets `exists()`.
 */
export async function createNewFolder(folder: string, exists: () => KinemateError): Promise<void> {
  if (!(await tryCreateFolder(folder))) throw exists();
}

/** Makes one folder, only if nothing has its name yet. Returns false when it already exists. */
export function tryCreateFolder(folder: string): Promise<boolean> {
  // Not recursive: an existing folder must fail, never be reused.
  return created(folder, () => mkdir(folder));
}

/**
 * Makes one file with `text`, only if nothing has its name yet. Returns false when it already exists.
 * When two people try at the same moment, exactly one gets true. Others may read the new file as
 * empty for a moment, before `text` is in it.
 */
export function createNewFile(file: string, text: string): Promise<boolean> {
  // Windows answers "access denied" while an old file of the same name is still being deleted.
  return created(file, () => retryWhileBusy(() => writeFile(file, text, { flag: "wx" })));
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
