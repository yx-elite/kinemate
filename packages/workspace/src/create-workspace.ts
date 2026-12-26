import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { type OpenedWorkspace, WorkspaceFile, workspaceNameProblem } from "@kinemate/schema";
import { WorkspaceExistsError } from "./errors.ts";
import { createNewFolder } from "./fs/create-new.ts";
import { writeJsonSafely } from "./fs/write-json-safely.ts";
import { resolveTypedPath } from "./location.ts";
import { checkName } from "./names.ts";
import { currentPersonWithProfile } from "./person.ts";
import { addRecent } from "./recent.ts";
import { workspaceFolder, workspacePaths } from "./paths.ts";

/**
 * Makes `<name>.kinemate` inside `parent`, writes its workspace.json and puts it on the recent list.
 * Fails with `WorkspaceExistsError` when the folder exists, and leaves that folder as it was.
 */
export async function createWorkspace(parent: string, name: string): Promise<OpenedWorkspace> {
  const cleanName = checkName(name, workspaceNameProblem);
  const paths = workspacePaths(workspaceFolder(resolveTypedPath(parent), cleanName));

  // workspace.json comes first: from then on the folder opens as a workspace, even if Kinemate
  // stops before the folders below are made. Adding a module makes `modules/` when it's missing.
  const file: WorkspaceFile = {
    format: 1,
    id: randomUUID(),
    name: cleanName,
    units: "mm",
    createdAt: new Date().toISOString(),
    createdBy: await currentPersonWithProfile(),
  };
  if (!(await createNewFolder(paths.root, () => writeJsonSafely(paths.file, WorkspaceFile, file)))) throw new WorkspaceExistsError(paths.root);
  await Promise.all([mkdir(paths.modules), mkdir(paths.exports)]);
  await addRecent(file.id, paths.root);
  return { id: file.id, name: file.name, path: paths.root, modules: [], broken: [] };
}
