import { constants } from "node:fs";
import { access } from "node:fs/promises";
import path from "node:path";
import { type BuildPlace, WorkspaceFile } from "@kinemate/schema";
import { readJson } from "./fs/read-json.ts";
import { listModules } from "./list-modules.ts";
import { displayPath } from "./location.ts";
import { workspacePaths } from "./paths.ts";
import { listRecent } from "./recent.ts";

/** The workspaces on the recent list you can add a module to, newest first. One that can't be read, such as one of a newer Kinemate, or can't be written to, is left out. */
export async function placesToBuild(): Promise<BuildPlace[]> {
  const places = await Promise.all(
    (await listRecent()).map(async ({ id, path: root }): Promise<BuildPlace[]> => {
      try {
        const file = await readJson(workspacePaths(root).file, WorkspaceFile);
        if (!file) return [];
        await access(root, constants.W_OK);
        const { modules } = await listModules(root);
        return [{ id, name: file.name, folder: displayPath(path.dirname(root)), taken: modules.map(({ name }) => name.toLocaleLowerCase()) }];
      } catch {
        return [];
      }
    }),
  );
  return places.flat();
}
