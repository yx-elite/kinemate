import path from "node:path";
import { type BrokenModule, type CardBuilder, type CardBuilders, type LockState, type OpenedModule, pinOf, type Profile, type RecentWorkspace, type SearchWorkspace, type TabWorkspace, usualOrder, type WorkspaceCard, WorkspaceFile } from "@kinemate/schema";
import { catchKinemateError, KinemateError } from "./errors.ts";
import { readJson } from "./fs/read-json.ts";
import { listModuleNames, listModules } from "./list-modules.ts";
import { displayPath, isNetworkPath } from "./location.ts";
import { moduleCards } from "./module-cards.ts";
import { WORKSPACE_SUFFIX, workspacePaths } from "./paths.ts";
import { currentProfile } from "./person.ts";
import { loadSettings } from "./settings-store.ts";
import { listRecent } from "./recent.ts";

async function readWorkspaceWith<M>({ id, path: root }: RecentWorkspace, readModules: (root: string) => Promise<{ modules: M[]; broken: BrokenModule[] }>) {
  const base = { id, path: root };
  const fallbackName = path.basename(root, WORKSPACE_SUFFIX);
  const read = await catchKinemateError(Promise.all([readJson(workspacePaths(root).file, WorkspaceFile), readModules(root)]));
  if (read instanceof KinemateError) return { ...base, name: fallbackName, modules: [] as M[], broken: [] as BrokenModule[], problem: read.message };
  const [file, listed] = read;
  return { ...base, name: file?.name ?? fallbackName, ...listed, problem: null };
}

const readWorkspaceOverview = (entry: RecentWorkspace) => readWorkspaceWith(entry, listModules);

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
  // Your own lock keeps the profile you had when you started building. Show the one you have now, like the sidebar does.
  const person = mine && builder ? { user: builder.user, computer: builder.computer, ...profile } : builder;
  return [{ moduleId: module.id, module: module.name, person, mine, state: CARD_STATE[lock.kind] }];
}

/** How many modules of a workspace show on Home, and how many modules you opened last it lists to go back to. */
const [SHOWN, LATELY] = [4, 5];

/**
 * What the home screen shows: every workspace on the recent list, the pinned ones first and then the one opened last,
 * each with its first modules, and the modules you opened last. A broken workspace.json gives a card with `problem` set.
 */
export async function loadHome(): Promise<{ workspaces: WorkspaceCard[]; lately: OpenedModule[] }> {
  const settings = await loadSettings();
  const read = await Promise.all((await listRecent()).map(async (entry) => ({ ...(await readWorkspaceOverview(entry)), openedAt: entry.lastOpenedAt })));
  const pins = new Set(settings.pinned);
  const workspaces = read
    .map(async ({ modules, ...rest }) => ({ ...rest, count: modules.length, modules: await moduleCards(rest, modules, { most: SHOWN, settings }) }));
  const lately = settings.recentModules.flatMap(({ workspaceId, moduleId }) => {
    const workspace = read.find(({ id }) => id === workspaceId);
    const module = workspace?.modules.find(({ id }) => id === moduleId);
    return workspace && module ? [{ workspace: { id: workspace.id, name: workspace.name }, module }] : [];
  });
  return {
    workspaces: (await Promise.all(workspaces)).sort((a, b) => usualOrder({ ...a, pinned: pins.has(pinOf(a.id)) }, { ...b, pinned: pins.has(pinOf(b.id)) })),
    lately: lately.slice(0, LATELY),
  };
}

/** The name of a workspace on the recent list, or its folder's when its workspace.json can't be read. */
export async function recentName({ path: root }: RecentWorkspace): Promise<string> {
  const file = await readJson(workspacePaths(root).file, WorkspaceFile).catch(() => undefined);
  return file?.name ?? path.basename(root, WORKSPACE_SUFFIX);
}

/** Who builds which module, in every workspace on the recent list, by workspace id. */
export async function listRecentBuilders(lockOf: LockOf): Promise<CardBuilders> {
  const profile = await currentProfile();
  const builders = (await listRecent()).map(async (entry) => {
    // Only the modules' ids and names: skip workspace.json, currentRevision and lastChange scans every few seconds.
    const listed = await catchKinemateError(listModuleNames(entry.path));
    const modules = listed instanceof KinemateError ? [] : listed.modules;
    // A lock that can't be read, such as one of a newer Kinemate, leaves out its module alone.
    const each = await Promise.all(modules.map((module) => lockOf({ root: entry.path, moduleId: module.id }).then((lock) => cardBuilder(module, lock, profile), () => [])));
    return [entry.id, each.flat()] as const;
  });
  return Object.fromEntries(await Promise.all(builders));
}

/** Lightweight names and problems for only the workspace `ids` open in desktop tabs. */
export async function listTabWorkspaces(ids: readonly string[]): Promise<TabWorkspace[]> {
  const wanted = new Set(ids);
  if (wanted.size === 0) return [];
  const entries = (await loadSettings()).recentWorkspaces.filter((entry) => wanted.has(entry.id));
  return Promise.all(
    entries.map(async (entry) => {
      const { path: _, ...summary } = await readWorkspaceWith(entry, listModuleNames);
      return summary;
    }),
  );
}

/** Every known workspace and its modules, for the quick-search palette. */
export async function listSearchWorkspaces(): Promise<SearchWorkspace[]> {
  // Every workspace on the list, also one whose share is away: it comes with its problem, so the
  // desktop app's tabs keep it instead of closing them.
  const items = await Promise.all((await loadSettings()).recentWorkspaces.toSorted((a, b) => b.lastOpenedAt.localeCompare(a.lastOpenedAt)).map(readWorkspaceOverview));
  return Promise.all(items.map(async ({ path: root, ...item }) => ({ ...item, folder: displayPath(path.dirname(root)), network: await isNetworkPath(root) })));
}
