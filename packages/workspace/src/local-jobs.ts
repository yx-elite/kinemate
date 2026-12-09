import { mkdir, mkdtemp, rm } from "node:fs/promises";
import path from "node:path";
import { localJobsFolder } from "./paths.ts";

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
