import { lstat, readdir, rm } from "node:fs/promises";
import path from "node:path";
import { readFolder } from "./fs/read-folder.ts";
import { retryWhileBusy } from "./fs/retry-while-busy.ts";
import { isQuestionsFolder, localCacheFolder, localChatsFolder, localHelpersFolder, localJobsFolder, localRunsFolder } from "./paths.ts";

/** What this computer's local cache holds: where it is, how many STEP files it has copies of, and its size. */
export type LocalCopies = { folder: string; steps: number; bytes: number };

/** The local cache: copies of STEP files, their fast reopen copies, the pieces of big files, and what crashed imports left. */
export async function localCopies(): Promise<LocalCopies> {
  const folder = localCacheFolder();
  const entries = await readdir(folder, { recursive: true, withFileTypes: true }).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
  // A file can go while this counts, such as a finished import's temporary copy.
  const sizes = await Promise.all(entries.filter((entry) => entry.isFile()).map((entry) => lstat(path.join(entry.parentPath, entry.name)).then((found) => found.size, () => 0)));
  const steps = (await readFolder(path.join(folder, "steps"))).filter((entry) => entry.isDirectory()).length;
  return { folder, steps, bytes: sizes.reduce((sum, size) => sum + size, 0) };
}

/**
 * Deletes everything in the local cache. It can all be made again: the next job copies the STEP
 * file in from the workspace again and checks it, and the next processing makes a new reopen copy. A file in use, such
 * as an import still streaming in on Windows, stays. So do the folders of the jobs and the AI runs: each
 * deletes its own, and one can start while this runs. The empty folders the questions run in stay for the same reason, and so does the
 * one where a helper shows it runs. The AI program of a run works in its chat's folder, so the folder of a chat that
 * goes on (`goesOn`, by its id) stays too.
 */
export async function clearLocalCopies(goesOn: (chat: string) => boolean = () => false): Promise<void> {
  const folder = localCacheFolder();
  const stays = [localJobsFolder(), localRunsFolder(), localHelpersFolder(), localChatsFolder()];
  const targets = (await readFolder(folder)).map((entry) => path.join(folder, entry.name)).filter((target) => !stays.includes(target) && !isQuestionsFolder(target));
  const chats = await readFolder(localChatsFolder());
  for (const target of [...targets, ...chats.map((chat) => path.join(localChatsFolder(), chat.name))]) {
    // Asked right before each one goes: a chat can go on while this runs.
    if (goesOn(path.basename(target))) continue;
    await retryWhileBusy(() => rm(target, { recursive: true, force: true })).catch((error: unknown) => console.error(`Kinemate couldn't delete the local copy ${target}:`, error));
  }
}
