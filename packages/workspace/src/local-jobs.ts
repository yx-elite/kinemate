import { mkdir, mkdtemp, rm } from "node:fs/promises";
import path from "node:path";
import { readFolder } from "./fs/read-folder.ts";
import { localJobsFolder, localPaths } from "./paths.ts";

/** How the worker names a file it is still saving next to a STEP file's copy: `save_copy` in step_doc.py. */
const SAVING = ".saving-";

/** A new, empty folder for one job on this computer's own disk. The job deletes it when it ends. */
export async function makeLocalJobFolder(): Promise<string> {
  await mkdir(localJobsFolder(), { recursive: true });
  return mkdtemp(path.join(localJobsFolder(), "job-"));
}

/**
 * Deletes the job folders an earlier run of the helper left behind, such as after a crash. Call it
 * when the helper starts, before any job runs: one helper uses this computer's local cache, so every
 * folder in it is then a leftover.
 */
export function removeLocalJobFolders(): Promise<void> {
  return rm(localJobsFolder(), { recursive: true, force: true });
}

/**
 * Deletes the half-saved files a stopped job left next to the local copy of the STEP file with this
 * SHA-256, such as a fast reopen copy. Cancel stops the worker at once, before it can delete them.
 * Call it before a heavy job on that file starts: this computer runs one at a time, so no other job
 * is saving there.
 */
export async function removeUnfinishedSaves(sha256: string): Promise<void> {
  const { folder } = localPaths(sha256);
  const left = (await readFolder(folder)).filter((entry) => entry.name.startsWith(SAVING));
  await Promise.all(left.map((entry) => rm(path.join(folder, entry.name), { recursive: true, force: true })));
}
