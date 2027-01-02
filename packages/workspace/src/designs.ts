import { rm, stat } from "node:fs/promises";
import { type ModuleSummary, WorkspaceFile } from "@kinemate/schema";
import { readJson } from "./fs/read-json.ts";
import { listModules } from "./list-modules.ts";
import { modulePaths, workspacePaths } from "./paths.ts";
import { listRecent } from "./recent.ts";
import { loadSettings } from "./settings-store.ts";

export type Design = { workspace: { id: string; name: string; path: string }; module: ModuleSummary };

/** The modules Kinora designs or designed, of every workspace on the recent list, the one opened last first. One never opened here counts from its last work. A workspace that can't be read is left out. */
export async function listDesigns(): Promise<Design[]> {
  const { recentModules } = await loadSettings();
  const opened = new Map(recentModules.map(({ workspaceId, moduleId, lastOpenedAt }) => [`${workspaceId}/${moduleId}`, lastOpenedAt]));
  const found = await Promise.all(
    (await listRecent()).map(async ({ id, path: root }) => {
      try {
        const file = await readJson(workspacePaths(root).file, WorkspaceFile);
        if (!file) return [];
        const { modules } = await listModules(root);
        const made = await Promise.all(modules.map(async (module) => ({ module, worked: await stat(modulePaths(root, module.id).design.make).catch(() => null) })));
        return made.flatMap(({ module, worked }) => (worked ? [{ design: { workspace: { id, name: file.name, path: root }, module }, at: opened.get(`${id}/${module.id}`) ?? worked.mtime.toISOString() }] : []));
      } catch {
        return [];
      }
    }),
  );
  return found.flat().sort((a, b) => b.at.localeCompare(a.at)).map(({ design }) => design);
}

/** A mark of a design's file, "" when there is none. Another one later: somebody worked on the design since. */
export const designStamp = (file: string): Promise<string> => stat(file).then(({ mtimeMs, size }) => `${mtimeMs} ${size}`, () => "");

/** Deletes the folder on this computer where the AI program worked on a design. */
export const forgetDesignRoom = (folder: string): Promise<void> => rm(folder, { recursive: true, force: true, maxRetries: 3 });
