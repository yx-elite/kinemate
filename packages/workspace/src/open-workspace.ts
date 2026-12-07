import { type OpenedWorkspace, WorkspaceFile } from "@kinemate/schema";
import { NotAWorkspaceError } from "./errors.ts";
import { readJson } from "./fs/read-json.ts";
import { listModules } from "./list-modules.ts";
import { resolveTypedPath } from "./location.ts";
import { workspacePaths } from "./paths.ts";
import { addRecent, findWorkspacePath } from "./recent.ts";

/** Reads a workspace folder with its modules, and puts it at the top of the recent list. */
export async function openWorkspace(folder: string): Promise<OpenedWorkspace> {
  const root = resolveTypedPath(folder);
  const file = await readJson(workspacePaths(root).file, WorkspaceFile);
  if (!file) throw new NotAWorkspaceError(root);
  const { modules, broken } = await listModules(root);
  await addRecent(file.id, root);
  return { id: file.id, name: file.name, path: root, modules, broken };
}

/** Opens a workspace from the recent list by its id. */
export async function openWorkspaceById(id: string): Promise<OpenedWorkspace> {
  return openWorkspace(await findWorkspacePath(id));
}
