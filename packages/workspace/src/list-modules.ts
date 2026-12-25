import { stat } from "node:fs/promises";
import path from "node:path";
import { type BrokenModule, ModuleFile, type ModuleSummary } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { KinemateError } from "./errors.ts";
import { readFolder } from "./fs/read-folder.ts";
import { readJson } from "./fs/read-json.ts";
import { modulePaths, workspacePaths } from "./paths.ts";
import { currentRevision } from "./revisions.ts";

type Listed = { module: ModuleSummary } | { broken: BrokenModule };

/** Every module in a workspace, sorted by name. A module.json that can't be read is reported in `broken`, never fatal. */
export async function listModules(root: string): Promise<{ modules: ModuleSummary[]; broken: BrokenModule[] }> {
  const folders = (await readFolder(workspacePaths(root).modules)).filter((entry) => entry.isDirectory() && !entry.name.startsWith("."));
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
    if (!file) return { broken: { folder, problem: t("errors.notAModule") } };
    const revision = await currentRevision(root, folder);
    return { module: { id: folder, name: file.name, revision, updatedAt: await lastChange(root, folder, revision) } };
  } catch (error) {
    if (error instanceof KinemateError) return { broken: { folder, problem: error.message } };
    throw error;
  }
}

/**
 * When anything in the module last changed: the newest of its own files, its STEP file, which one
 * it is on, that one's 3D model once it is made, its versions folder, which changes as a version is saved, and
 * each version's own folder, which changes as its note is written or the version is deleted.
 * Files it doesn't have yet are left out; module.json is always there. `also` adds more files or folders to look at.
 */
async function lastChange(root: string, folder: string, latest: string | null, also: string[] = []): Promise<string> {
  const paths = modulePaths(root, folder);
  const versions = (await readFolder(paths.versions).catch(() => [])).map((entry) => path.join(paths.versions, entry.name));
  const files = [paths.file, paths.look, paths.placement, paths.motion, paths.current, paths.versions, ...versions, ...(latest ? [paths.revision(latest).file, paths.revisionCache(latest).model] : []), ...also];
  const times = await Promise.all(files.map((file) => stat(file).then((info) => info.mtimeMs, () => 0)));
  return new Date(Math.max(...times)).toISOString();
}

/**
 * When anything a teammate sees of the module last changed: what `updatedAt` covers, and its
 * history and proposals too. A teammate's screen asks for it every few seconds while someone else builds, and
 * reads the module again when it moves. Fastener answers live in look.json, so they count.
 */
export async function moduleChangedAt(root: string, moduleId: string): Promise<string> {
  return lastChange(root, moduleId, await currentRevision(root, moduleId), [modulePaths(root, moduleId).history, modulePaths(root, moduleId).proposals]);
}
