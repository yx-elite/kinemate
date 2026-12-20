import path from "node:path";
import { type CardBuilder, type CardBuilders, type LockState, type Profile, type RecentWorkspace, type SearchWorkspace, type WorkspaceCard, WorkspaceFile } from "@kinemate/schema";
import { catchKinemateError, KinemateError } from "./errors.ts";
import { readJson } from "./fs/read-json.ts";
import { listModules } from "./list-modules.ts";
import { displayPath, isNetworkPath } from "./location.ts";
import { WORKSPACE_SUFFIX, workspacePaths } from "./paths.ts";
import { currentProfile } from "./person.ts";
import { loadSettings } from "./settings-store.ts";
import { listRecent } from "./recent.ts";

async function readWorkspaceOverview({ id, path: root }: RecentWorkspace) {
  const base = { id, path: root, folder: displayPath(path.dirname(root)), network: await isNetworkPath(root) };
  const fallbackName = path.basename(root, WORKSPACE_SUFFIX);
  const read = await catchKinemateError(Promise.all([readJson(workspacePaths(root).file, WorkspaceFile), listModules(root)]));
  if (read instanceof KinemateError) return { ...base, name: fallbackName, modules: [], problem: read.message };
  const [file, { modules }] = read;
  return { ...base, name: file?.name ?? fallbackName, modules, problem: null };
}

/**
 * Reads one module's lock as this helper sees it. Only a watch kept over time can tell a builder who
 * stopped, so the helper passes its own.
 */
export type LockOf = (module: { root: string; moduleId: string }) => Promise<LockState>;

const CARD_STATE: Record<Exclude<LockState["kind"], "free">, CardBuilder["state"]> = {
  mine: "building",
  "mine-checking": "building",
  "mine-stopped": "not-responding",
  "theirs-alive": "building",
  "theirs-checking": "building",
  "theirs-stale": "not-responding",
  "unknown-checking": "building",
  "unknown-stale": "not-responding",
};

function cardBuilder(module: { id: string; name: string }, lock: LockState, profile: Profile | undefined): CardBuilder[] {
  if (lock.kind === "free") return [];
  const mine = lock.kind.startsWith("mine");
  const builder = "builder" in lock.lock ? lock.lock.builder : null;
  // Your own lock keeps the profile you had when you started building. Show the one you have now, like the rail does.
  const person = mine && builder ? { user: builder.user, computer: builder.computer, ...profile } : builder;
  return [{ moduleId: module.id, module: module.name, person, mine, state: CARD_STATE[lock.kind] }];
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

/** Who builds which module, in every workspace on the recent list, by workspace id. */
export async function listRecentBuilders(lockOf: LockOf): Promise<CardBuilders> {
  const profile = await currentProfile();
  const builders = (await listRecent()).map(async (entry) => {
    // Only the modules: the card title and folder come with the page, so workspace.json isn't read every few seconds.
    const listed = await catchKinemateError(listModules(entry.path));
    const modules = listed instanceof KinemateError ? [] : listed.modules;
    const each = await Promise.all(modules.map(async (module) => cardBuilder(module, await lockOf({ root: entry.path, moduleId: module.id }), profile)));
    return [entry.id, each.flat()] as const;
  });
  return Object.fromEntries(await Promise.all(builders));
}

/** Every known workspace and its modules, for the quick-search palette. */
export async function listSearchWorkspaces(): Promise<SearchWorkspace[]> {
  // Every workspace on the list, also one whose share is away: it comes with its problem, so the
  // desktop app's tabs keep it instead of closing them.
  const items = await Promise.all((await loadSettings()).recentWorkspaces.toSorted((a, b) => b.lastOpenedAt.localeCompare(a.lastOpenedAt)).map(readWorkspaceOverview));
  return items.map(({ id, name, folder, network, modules, problem }) => ({ id, name, folder, network, modules, problem }));
}
