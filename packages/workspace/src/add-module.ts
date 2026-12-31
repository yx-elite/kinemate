import { mkdir } from "node:fs/promises";
import { ModuleFile, type ModuleSummary, WorkspaceFile, moduleIdFor, moduleNameProblem, nameEnding } from "@kinemate/schema";
import { ModuleExistsError, NotAWorkspaceError } from "./errors.ts";
import { createNewFolder } from "./fs/create-new.ts";
import { readJson } from "./fs/read-json.ts";
import { writeJsonSafely } from "./fs/write-json-safely.ts";
import { checkName } from "./names.ts";
import { nameTaken } from "./rename-module.ts";
import { assertWorkspaceKnown } from "./newer.ts";
import { currentPersonWithProfile } from "./person.ts";
import { modulePaths, workspacePaths } from "./paths.ts";

/**
 * Makes `modules/<id>/` in the workspace at `root` and writes its module.json. When two people add
 * the same name at the same moment, exactly one wins and the other gets `ModuleExistsError`. When a
 * module of another name has that folder, the new one gets the next free one, such as `pick-place-2`.
 */
export async function addModule(root: string, name: string): Promise<ModuleSummary> {
  const cleanName = checkName(name, moduleNameProblem);
  const workspace = workspacePaths(root);
  // Never make folders for a workspace whose folder is gone.
  if (!(await readJson(workspace.file, WorkspaceFile))) throw new NotAWorkspaceError(root);
  await assertWorkspaceKnown(root);

  // A renamed module keeps its folder, so a free folder doesn't mean the name is free.
  if (await nameTaken(root, cleanName)) throw new ModuleExistsError(cleanName);
  await mkdir(workspace.modules, { recursive: true });
  const made = { format: 1, name: cleanName, kind: "module", createdAt: new Date().toISOString(), createdBy: await currentPersonWithProfile() } as const;
  let id = moduleIdFor(cleanName);
  let paths = modulePaths(root, id);
  for (let next = 2; !(await createNewFolder(paths.root, () => writeJsonSafely(paths.file, ModuleFile, { ...made, id }))); next++) {
    const there = await readJson(paths.file, ModuleFile).catch(() => undefined);
    // One that can't be read, or that someone is adding right now, may have this name.
    if (!there || (await nameTaken(root, cleanName))) throw new ModuleExistsError(cleanName);
    id = moduleIdFor(nameEnding(cleanName, `${next}`));
    paths = modulePaths(root, id);
  }
  await Promise.all([mkdir(paths.source), mkdir(paths.cache), mkdir(paths.versions)]);
  return { id, name: cleanName, revision: null, updatedAt: new Date().toISOString() };
}
