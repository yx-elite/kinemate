import { rm } from "node:fs/promises";
import path from "node:path";
import { readFolder } from "./fs/read-folder.ts";
import { leftoverFolders, makeOwnFolder } from "./own-folders.ts";
import { localJobsFolder, localPaths } from "./paths.ts";

/**
 * How the worker of an older Kinemate named what it was still writing in the local files of a STEP file: a fast
 * reopen copy, the cut job's index and a cut-out. Now these stand in the job's own folder, because two copies of
 * Kinemate can process the same file at once.
 */
const UNFINISHED = [".saving-", ".index-", ".cutting-"];

/** A new, empty folder for one job on this computer's own disk. The job deletes it when it ends. */
export function makeLocalJobFolder(): Promise<string> {
  return makeOwnFolder(localJobsFolder(), "job");
}

/**
 * Deletes the job folders a helper that no longer runs left behind, such as after a crash. Call it
 * when the helper starts. The jobs of another Kinemate that is open on this computer stay.
 */
export async function removeLocalJobFolders(): Promise<void> {
  await Promise.all((await leftoverFolders(localJobsFolder())).map((folder) => rm(folder, { recursive: true, force: true })));
}

/**
 * Deletes the half-written files a stopped job of an older Kinemate left in the local files of the STEP file with
 * this SHA-256, and in its pieces' folder: a fast reopen copy, the cut job's index or a cut-out.
 */
export async function removeUnfinishedSaves(sha256: string): Promise<void> {
  const { folder, pieces } = localPaths(sha256);
  for (const where of [folder, pieces]) {
    const left = (await readFolder(where)).filter((entry) => UNFINISHED.some((start) => entry.name.startsWith(start)));
    await Promise.all(left.map((entry) => rm(path.join(where, entry.name), { recursive: true, force: true })));
  }
}
