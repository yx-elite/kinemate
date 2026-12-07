import { mkdir } from "node:fs/promises";
import path from "node:path";
import { FolderNotFoundError, type KinemateError } from "../errors.ts";

/**
 * Makes one folder, only if nothing has its name yet. Making a folder is all or nothing, so when two
 * people try at the same moment, exactly one wins and the other gets `exists()`.
 */
export async function createNewFolder(folder: string, exists: () => KinemateError): Promise<void> {
  try {
    // Not recursive: an existing folder must fail, never be reused.
    await mkdir(folder);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "EEXIST") throw exists();
    if (code === "ENOENT" || code === "ENOTDIR") throw new FolderNotFoundError(path.dirname(folder));
    throw error;
  }
}
