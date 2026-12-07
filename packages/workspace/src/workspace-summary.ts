import path from "node:path";
import { type RecentWorkspace, type SearchWorkspace, type WorkspaceCard, WorkspaceFile } from "@kinemate/schema";
import { catchKinemateError, KinemateError } from "./errors.ts";
import { readJson } from "./fs/read-json.ts";
import { listModules } from "./list-modules.ts";
import { displayPath, isNetworkPath } from "./location.ts";
import { WORKSPACE_SUFFIX, workspacePaths } from "./paths.ts";
import { listRecent } from "./recent.ts";

async function readWorkspaceOverview({ id, path: root }: RecentWorkspace) {
  const base = { id, path: root, folder: displayPath(path.dirname(root)), network: isNetworkPath(root) };
  const fallbackName = path.basename(root, WORKSPACE_SUFFIX);
  const read = await catchKinemateError(Promise.all([readJson(workspacePaths(root).file, WorkspaceFile), listModules(root)]));
  if (read instanceof KinemateError) return { ...base, name: fallbackName, modules: [], problem: read.message };
  const [file, { modules }] = read;
  return { ...base, name: file?.name ?? fallbackName, modules, problem: null };
}

/** Everything one home screen card shows. A broken workspace.json gives a card with `problem` set. */
export async function summarizeWorkspace(entry: RecentWorkspace): Promise<WorkspaceCard> {
  const { modules, ...rest } = await readWorkspaceOverview(entry);
  return { ...rest, modules: modules.length };
}

/** A card for every workspace on the recent list, newest first. */
export async function listRecentCards(): Promise<WorkspaceCard[]> {
  return Promise.all((await listRecent()).map(summarizeWorkspace));
}

/** Every known workspace and its modules, for the quick-search palette. */
export async function listSearchWorkspaces(): Promise<SearchWorkspace[]> {
  const items = await Promise.all((await listRecent()).map(readWorkspaceOverview));
  return items.map(({ id, name, folder, network, modules }) => ({ id, name, folder, network, modules }));
}
