import { ModuleFile, moduleNameProblem } from "@kinemate/schema";
import { KinemateError, ModuleExistsError, ModuleNotFoundError } from "./errors.ts";
import { readJson } from "./fs/read-json.ts";
import { writeJsonSafely } from "./fs/write-json-safely.ts";
import { listModules } from "./list-modules.ts";
import { assertStillMine, type HeldLock } from "./lock/lock.ts";
import { checkName } from "./names.ts";
import { modulePaths } from "./paths.ts";

/** Someone renamed the module after you last saw its name, so nothing was saved. `current` is its name now. */
export class RenamedMeanwhileError extends KinemateError {
  constructor(current: string) {
    super("RENAMED_MEANWHILE", `Someone renamed this module to "${current}". Save again to rename it anyway.`);
  }
}

/** True when another module of the workspace at `root` is called `name`. Upper and lower case count as the same. */
export async function nameTaken(root: string, name: string, except?: string): Promise<boolean> {
  const { modules } = await listModules(root);
  const wanted = name.toLocaleLowerCase();
  return modules.some((module) => module.id !== except && module.name.toLocaleLowerCase() === wanted);
}

/**
 * Gives the module a new name, with its lock held. `seen` is the name you saw: when module.json
 * says another, someone renamed it first, and it fails with `RenamedMeanwhileError` without saving.
 * Its folder keeps its name, so links and open windows keep working. Gives the new name.
 */
export async function renameModule(held: HeldLock, seen: string, name: string): Promise<string> {
  const cleanName = checkName(name, moduleNameProblem);
  const paths = modulePaths(held.root, held.moduleId);
  const file = await readJson(paths.file, ModuleFile);
  if (!file) throw new ModuleNotFoundError();
  if (file.name !== seen) throw new RenamedMeanwhileError(file.name);
  if (file.name === cleanName) return cleanName;
  if (await nameTaken(held.root, cleanName, held.moduleId)) throw new ModuleExistsError(cleanName);
  await assertStillMine(held);
  await writeJsonSafely(paths.file, ModuleFile, { ...file, name: cleanName });
  return cleanName;
}
