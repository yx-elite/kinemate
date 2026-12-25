import { type OpenedWorkspace, WorkspaceFile } from "@kinemate/schema";
import { NotAWorkspaceError } from "./errors.ts";
import { readJson } from "./fs/read-json.ts";
import { listModules } from "./list-modules.ts";
import { resolveTypedPath } from "./location.ts";
import { workspacePaths } from "./paths.ts";
import { addRecent, findWorkspacePath } from "./recent.ts";

/**
 * Reads a workspace folder with its modules, and puts it at the top of the recent list, with the module you open in it
 * (`moduleId`). The id and the path are those of the list: see `addRecent`.
 */
export async function openWorkspace(folder: string, moduleId?: string): Promise<OpenedWorkspace> {
  const root = resolveTypedPath(folder);
  const file = await readJson(workspacePaths(root).file, WorkspaceFile);
  if (!file) throw new NotAWorkspaceError(root);
  const { modules, broken } = await listModules(root);
  const { id, path } = await addRecent(file.id, root, modules.some((module) => module.id === moduleId) ? moduleId : undefined);
  return { id, name: file.name, path, modules, broken };
}

/** Opens a workspace from the recent list by its id, or a module in it. */
export async function openWorkspaceById(id: string, moduleId?: string): Promise<OpenedWorkspace> {
  return openWorkspace(await findWorkspacePath(id), moduleId);
}
