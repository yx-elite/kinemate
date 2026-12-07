import path from "node:path";
import { type RecentWorkspace, type WorkspaceCard, WorkspaceFile } from "@kinemate/schema";
import { catchKinemateError, KinemateError } from "./errors.ts";
import { readJson } from "./fs/read-json.ts";
import { listModules } from "./list-modules.ts";
import { displayPath, isNetworkPath } from "./location.ts";
import { WORKSPACE_SUFFIX, workspacePaths } from "./paths.ts";
import { listRecent } from "./recent.ts";

/** Everything one home screen card shows. A broken workspace.json gives a card with `problem` set. */
export async function summarizeWorkspace({ id, path: root }: RecentWorkspace): Promise<WorkspaceCard> {
  const card = { id, path: root, folder: displayPath(path.dirname(root)), network: isNetworkPath(root) };
  const fallbackName = path.basename(root, WORKSPACE_SUFFIX);
  const read = await catchKinemateError(Promise.all([readJson(workspacePaths(root).file, WorkspaceFile), listModules(root)]));
  if (read instanceof KinemateError) return { ...card, name: fallbackName, modules: 0, problem: read.message };
  const [file, { modules }] = read;
  return { ...card, name: file?.name ?? fallbackName, modules: modules.length, problem: null };
}

/** A card for every workspace on the recent list, newest first. */
export async function listRecentCards(): Promise<WorkspaceCard[]> {
  return Promise.all((await listRecent()).map(summarizeWorkspace));
}
