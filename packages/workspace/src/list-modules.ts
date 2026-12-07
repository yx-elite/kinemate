import type { Dirent } from "node:fs";
import { readdir } from "node:fs/promises";
import { type BrokenModule, ModuleFile, type ModuleSummary } from "@kinemate/schema";
import { KinemateError } from "./errors.ts";
import { readJson } from "./fs/read-json.ts";
import { modulePaths, workspacePaths } from "./paths.ts";

type Listed = { module: ModuleSummary } | { broken: BrokenModule };

/** Every module in a workspace, sorted by name. A module.json that can't be read is reported in `broken`, never fatal. */
export async function listModules(root: string): Promise<{ modules: ModuleSummary[]; broken: BrokenModule[] }> {
  let entries: Dirent[];
  try {
    entries = await readdir(workspacePaths(root).modules, { withFileTypes: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return { modules: [], broken: [] };
    throw error;
  }
  const folders = entries.filter((entry) => entry.isDirectory() && !entry.name.startsWith("."));
  const listed = await Promise.all(folders.map((entry) => readModule(root, entry.name)));
  return {
    modules: listed
      .flatMap((item) => ("module" in item ? [item.module] : []))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" })),
    broken: listed.flatMap((item) => ("broken" in item ? [item.broken] : [])),
  };
}

async function readModule(root: string, folder: string): Promise<Listed> {
  try {
    const file = await readJson(modulePaths(root, folder).file, ModuleFile);
    if (!file) return { broken: { folder, problem: "It has no module.json." } };
    return { module: { id: folder, name: file.name } };
  } catch (error) {
    if (error instanceof KinemateError) return { broken: { folder, problem: error.message } };
    throw error;
  }
}
