import { mkdir } from "node:fs/promises";
import { ModuleFile, type ModuleSummary, WorkspaceFile, moduleIdFor, moduleNameProblem } from "@kinemate/schema";
import { ModuleExistsError, NotAWorkspaceError } from "./errors.ts";
import { createNewFolder } from "./fs/create-new.ts";
import { readJson } from "./fs/read-json.ts";
import { writeJsonSafely } from "./fs/write-json-safely.ts";
import { checkName } from "./names.ts";
import { nameTaken } from "./rename-module.ts";
import { currentPersonWithProfile } from "./person.ts";
import { modulePaths, workspacePaths } from "./paths.ts";

/**
 * Makes `modules/<id>/` in the workspace at `root` and writes its module.json. When two people add
 * the same name at the same moment, exactly one wins and the other gets `ModuleExistsError`.
 */
export async function addModule(root: string, name: string): Promise<ModuleSummary> {
  const cleanName = checkName(name, moduleNameProblem);
  const workspace = workspacePaths(root);
  // Never make folders for a workspace whose folder is gone.
  if (!(await readJson(workspace.file, WorkspaceFile))) throw new NotAWorkspaceError(root);

  // A renamed module keeps its folder, so a free folder doesn't mean the name is free.
  if (await nameTaken(root, cleanName)) throw new ModuleExistsError(cleanName);
  const id = moduleIdFor(cleanName);
  const paths = modulePaths(root, id);
  await mkdir(workspace.modules, { recursive: true });
  await createNewFolder(paths.root, () => new ModuleExistsError(cleanName));

  const file: ModuleFile = { format: 1, id, name: cleanName, kind: "module", createdAt: new Date().toISOString(), createdBy: await currentPersonWithProfile() };
  await writeJsonSafely(paths.file, ModuleFile, file);
  await Promise.all([mkdir(paths.source), mkdir(paths.cache), mkdir(paths.versions)]);
  return { id, name: cleanName, latestRevision: null, updatedAt: new Date().toISOString() };
}
