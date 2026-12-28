import { randomUUID } from "node:crypto";
import { rename, rm } from "node:fs/promises";
import path from "node:path";
import { WorkspaceFile } from "@kinemate/schema";
import { DeleteUnfinishedError, NotDeletableError } from "./errors.ts";
import { readJson } from "./fs/read-json.ts";
import { retryWhileBusy } from "./fs/retry-while-busy.ts";
import { assertStillMine, type HeldLock } from "./lock/lock.ts";
import { isWorkspaceFolder, modulePaths, workspacePaths } from "./paths.ts";
import { idOnList } from "./recent.ts";
import { forgetDeleted } from "./settings-store.ts";
import { moveToTrash } from "./trash.ts";

/**
 * Deletes the module whose lock you hold, with its STEP files, cache, versions and lock, for
 * everyone. Fails with `LockLostError` when someone took over, and then nothing is deleted. Stop
 * its jobs and heartbeat first, so nothing writes into it meanwhile.
 */
export async function deleteModule(held: HeldLock): Promise<void> {
  await assertStillMine(held);
  await removeHidden(await hideFolder(modulePaths(held.root, held.moduleId).root));
}

/**
 * Moves the workspace folder at `root` to the system Trash or Recycle Bin under its own name, and
 * takes it off every list on this computer (`forgetDeleted`). When the Trash can't take the folder,
 * nothing is deleted and the workspace stays on every list; pass `{ permanent: true }` only after
 * asking the person to delete it permanently. The path comes from the recent list, so it touches
 * only a .kinemate folder that is still the workspace the list knows by this `id`, going by its
 * workspace.json, and fails with `NotDeletableError` otherwise.
 */
export async function deleteWorkspace(root: string, id: string, options: { permanent?: boolean } = {}): Promise<void> {
  const file = isWorkspaceFolder(root) ? await readJson(workspacePaths(root).file, WorkspaceFile).catch(() => undefined) : undefined;
  if (!file || (await idOnList(root, file.id)) !== id) throw new NotDeletableError(root);
  if (options.permanent) {
    const hidden = await hideFolder(root);
    try {
      await removeHidden(hidden);
    } finally {
      await forgetDeleted(id);
    }
    return;
  }
  await moveToTrash(root);
  await forgetDeleted(id);
}

/** Renames the folder to a hidden name beside it in one step, so nobody ever opens it half deleted. Gives the hidden folder. */
async function hideFolder(folder: string): Promise<string> {
  const hidden = path.join(path.dirname(folder), `.deleting-${path.basename(folder)}-${randomUUID().slice(0, 8)}`);
  await retryWhileBusy(() => rename(folder, hidden));
  return hidden;
}

/** Deletes a hidden folder. A file another program holds open fails with `DeleteUnfinishedError`, and only the hidden folder is left. */
async function removeHidden(hidden: string): Promise<void> {
  try {
    await rm(hidden, { recursive: true, force: true, maxRetries: 5 });
  } catch (error) {
    throw new DeleteUnfinishedError(hidden, error);
  }
}
