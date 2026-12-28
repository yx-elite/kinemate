import { lstat, rename } from "node:fs/promises";
import path from "node:path";
import { WorkspaceFile, workspaceNameProblem } from "@kinemate/schema";
import { say } from "@kinemate/words";
import { RenamedMeanwhileError, WorkspaceExistsError, WorkspaceNotFoundError } from "./errors.ts";
import { exists } from "./fs/exists.ts";
import { readJson } from "./fs/read-json.ts";
import { retryWhileBusy } from "./fs/retry-while-busy.ts";
import { writeJsonSafely } from "./fs/write-json-safely.ts";
import { checkName } from "./names.ts";
import { isWorkspaceFolder, workspaceFolder, workspacePaths } from "./paths.ts";
import { findWorkspacePath, forgetWorkspacePath, idOnList, sameFolder } from "./recent.ts";
import { updateSettings } from "./settings-store.ts";

/** A workspace that has its new name. `folder` is the path its folder should get, or null where it has the right one or can't change. */
export type Renamed = { name: string; root: string; folder: string | null };

/**
 * Gives the workspace with this `id` on the recent list a new name, for everyone. `seen` is the name you saw: when
 * workspace.json says another, someone renamed it first, and it fails with `RenamedMeanwhileError` without saving. It
 * fails with `WorkspaceExistsError`, also without saving, when another folder has the name already.
 *
 * The folder still has its old name then: `moveWorkspaceFolder` gives it the new one, once nobody builds in it.
 * workspace.json lists the names its folder had, so the computers of teammates find it again (`whereNow`).
 */
export async function renameWorkspace(id: string, seen: string, name: string): Promise<Renamed> {
  const cleanName = checkName(name, workspaceNameProblem);
  const root = await findWorkspacePath(id);
  const { file: target } = workspacePaths(root);
  const file = await readJson(target, WorkspaceFile);
  // Another workspace may stand in its place now.
  if (!file || (await idOnList(root, file.id)) !== id) throw new WorkspaceNotFoundError();
  if (file.name !== seen) throw new RenamedMeanwhileError(say("errors.workspaceRenamed", { name: file.name }));

  const wanted = workspaceFolder(path.dirname(root), cleanName);
  // Only a real folder of ours moves: a link, or a folder someone named without .kinemate, keeps its name.
  const moves = wanted !== root && isWorkspaceFolder(root) && !(await lstat(root)).isSymbolicLink();
  // A new upper or lower case letter alone is the same folder on most disks.
  if (moves && (await exists(wanted)) && !(await sameFolder(root, wanted))) throw new WorkspaceExistsError(wanted);
  const [was, next] = [path.basename(root), path.basename(wanted)];
  const folders = moves ? [...new Set([...(file.folders ?? []), was])].filter((folder) => folder !== next).concat(next) : file.folders;
  if (moves || file.name !== cleanName) await writeJsonSafely(target, WorkspaceFile, { ...file, name: cleanName, ...(folders && { folders }) });
  return { name: cleanName, root, folder: moves ? wanted : null };
}

/**
 * Renames the folder of a workspace in one step, and points the recent list at it. Nobody may build in it meanwhile. Fails while
 * another program holds a file in it open, and then nothing changes. Once the folder moved it never fails: a list that couldn't be
 * saved finds the folder again by itself (`whereNow`).
 */
export async function moveWorkspaceFolder(root: string, folder: string): Promise<void> {
  await retryWhileBusy(() => rename(root, folder));
  forgetWorkspacePath(root);
  await updateSettings((settings) => ({ ...settings, recentWorkspaces: settings.recentWorkspaces.map((entry) => (entry.path === root ? { ...entry, path: folder } : entry)) })).catch((error: unknown) => console.error("Kinemate couldn't save the new place of a workspace:", error));
}
