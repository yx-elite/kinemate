import { createHash, randomUUID } from "node:crypto";
import { stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { type RecentWorkspace, WorkspaceFile } from "@kinemate/schema";
import { catchKinemateError, KinemateError, WorkspaceNotFoundError } from "./errors.ts";
import { exists } from "./fs/exists.ts";
import { readFolder } from "./fs/read-folder.ts";
import { readJson } from "./fs/read-json.ts";
import { driveOf } from "./location.ts";
import { isWorkspaceFolder, workspacePaths } from "./paths.ts";
import { loadSettings, updateSettings } from "./settings-store.ts";

const MAX_RECENT = 100;
const MAX_RECENT_MODULES = 300;

/**
 * Puts the workspace at `root`, whose workspace.json has the id `fileId`, at the top of the recent list, and its module
 * `moduleId` at the top of the modules you opened. Keeps at most 100 workspaces and 300 modules, each once.
 *
 * Gives the entry it made. Every page and request names a workspace by the entry's id, so a folder never takes the
 * place of another one that is still in use: a copy gets an id of its own, and the same folder by another path keeps
 * the path you opened first. Only a folder whose old place is gone, such as after a move, takes over its entry.
 */
export async function addRecent(fileId: string, root: string, moduleId?: string): Promise<RecentWorkspace> {
  const lastOpenedAt = new Date().toISOString();
  const known = (await loadSettings()).recentWorkspaces.filter((entry) => holds(entry, fileId));
  // Looked at before the settings change, so a slow drive never holds up another setting. A folder opened by its path on the list needs no look.
  const found = new Map(known.some((entry) => entry.path === root) ? [] : await Promise.all(known.map(async (entry) => [entry.path, await compare(entry, root)] as const)));

  const { recentWorkspaces } = await updateSettings((settings) => {
    const listed = settings.recentWorkspaces.filter((entry) => holds(entry, fileId));
    const own = listed.find((entry) => entry.path === root) ?? listed.find((entry) => found.get(entry.path) === "same") ?? listed.find((entry) => found.get(entry.path) === "gone");
    const free = (id: string) => settings.recentWorkspaces.every((entry) => entry.id !== id);
    const id = own?.id ?? [fileId, copyId(fileId, root)].find(free) ?? randomUUID();
    const path = own && found.get(own.path) === "same" ? own.path : root;
    return {
      ...settings,
      ...(moduleId !== undefined && {
        recentModules: [{ workspaceId: id, moduleId, lastOpenedAt }, ...settings.recentModules.filter((entry) => entry.workspaceId !== id || entry.moduleId !== moduleId)].slice(0, MAX_RECENT_MODULES),
      }),
      recentWorkspaces: [
        { id, path, lastOpenedAt, ...(id !== fileId && { copyOf: fileId }) },
        // The same folder can come back with a new id when it was made again, so match on both.
        ...settings.recentWorkspaces.filter((entry) => entry.id !== id && entry.path !== path),
      ].slice(0, MAX_RECENT),
    };
  });
  return recentWorkspaces[0];
}

/** True when `fileId` is the id in the workspace.json of `entry`. An older Kinemate leaves `copyOf` out, but a copy's own id still tells. */
const holds = ({ id, copyOf, path }: RecentWorkspace, fileId: string) => (copyOf ?? id) === fileId || id === copyId(fileId, path);

/** How the folder of an entry on the list stands to one that is opened: the same folder by another path, another one, or gone from its place. */
type Found = "same" | "other" | "gone";

async function compare(entry: RecentWorkspace, root: string): Promise<Found> {
  const read = await catchKinemateError(readJson(workspacePaths(entry.path).file, WorkspaceFile)).catch(() => "no answer" as const);
  // One whose workspace.json is damaged is still there.
  const there = read instanceof KinemateError || (typeof read === "object" && holds(entry, read.id));
  if (there) return (await sameFolder(entry.path, root)) ? "same" : "other";
  // Moved, renamed or deleted, or its drive is away. While it is away, a folder on your own disk is a copy: the
  // windows of the first one wait for the drive. One on another drive is the same, by a new letter or name.
  const away = read === "no answer" || !(await exists(driveOf(entry.path)));
  return away && driveOf(root) === driveOf(os.homedir()) ? "other" : "gone";
}

/** True when both paths lead to one folder on the disk, such as a drive letter and its network path, or a link. */
export async function sameFolder(a: string, b: string): Promise<boolean> {
  const [one, two] = await Promise.all([a, b].map((folder) => stat(folder, { bigint: true }).catch(() => undefined)));
  // A few network drives give every folder the number 0, which says nothing.
  return one !== undefined && two !== undefined && one.ino > 0 && one.ino === two.ino && one.dev === two.dev;
}

/** A copy's own id, worked out from its place, so its pins and chats are still there when it was off the list for a while. */
function copyId(fileId: string, root: string): string {
  const hash = createHash("sha256").update(`${fileId}\n${root}`).digest("hex");
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-8${hash.slice(13, 16)}-8${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}

/** The id this computer knows the workspace at `root` by, whose workspace.json has the id `fileId`. */
export async function idOnList(root: string, fileId: string): Promise<string> {
  const { recentWorkspaces } = await loadSettings();
  return recentWorkspaces.find((entry) => entry.path === root && holds(entry, fileId))?.id ?? fileId;
}

/**
 * The recent list, newest first. Workspaces whose folder is gone are hidden but kept, so a network
 * drive that comes back shows its workspaces again.
 */
export async function listRecent(): Promise<RecentWorkspace[]> {
  const checked = await Promise.all((await loadSettings()).recentWorkspaces.map(whereNow));
  return checked
    .filter(({ present }) => present)
    .map(({ entry }) => entry)
    .sort((a, b) => b.lastOpenedAt.localeCompare(a.lastOpenedAt));
}

/** Takes a workspace off the recent list. Its folder is never touched. */
export async function removeRecent(id: string): Promise<void> {
  await updateSettings((settings) => ({ ...settings, recentWorkspaces: settings.recentWorkspaces.filter((entry) => entry.id !== id) }));
  pathCache().clear();
}

/** Empties the recent list. No folder is touched. */
export async function clearRecent(): Promise<void> {
  await updateSettings((settings) => ({ ...settings, recentWorkspaces: [] }));
  pathCache().clear();
}

const PATH_CACHE = Symbol.for("kinemate.recent.paths");
const PATH_TTL = 5_000;
type CachedPath = { path: string; at: number };

const pathCache = (): Map<string, CachedPath> => {
  const store = globalThis as { [PATH_CACHE]?: Map<string, CachedPath> };
  store[PATH_CACHE] ??= new Map();
  return store[PATH_CACHE];
};

/** Drops any cached poll path for `root`, such as right after its folder moved or was deleted. */
export function forgetWorkspacePath(root: string): void {
  const cache = pathCache();
  for (const [key, value] of cache) {
    if (value.path === root) cache.delete(key);
  }
}

/**
 * The folder of a workspace on the recent list. Pass `{ cached: true }` strictly for read-only
 * polling routes (`/jobs`, `/lock`, `/changed`) to avoid reading `workspace.json` on every poll.
 * Every write, lock change, rename, or delete leaves `cached` false so disk state is checked fresh.
 */
export async function findWorkspacePath(id: string, { cached = false }: { cached?: boolean } = {}): Promise<string> {
  const entry = (await loadSettings()).recentWorkspaces.find((candidate) => candidate.id === id);
  if (!entry) throw new WorkspaceNotFoundError();
  const key = JSON.stringify([entry.id, entry.path]);
  if (cached) {
    const hit = pathCache().get(key);
    if (hit && Date.now() - hit.at < PATH_TTL) return hit.path;
  }
  const found = (await whereNow(entry)).entry.path;
  if (cached) pathCache().set(key, { path: found, at: Date.now() });
  return found;
}

/** When each entry whose folder is gone was last looked for, by its path, and how long it then rests, in milliseconds: a page asks every few seconds. */
const looked = new Map<string, number>();
const LOOK_AGAIN = 10_000;

/**
 * The entry with the place its folder has now, plus whether its workspace.json exists on disk.
 * A teammate who renames a workspace in Kinemate renames its folder too, so it is gone from the
 * place this computer knows. The folder beside it that lists the old name (`folders` of workspace.json)
 * is the same one, and the list follows it. Its folder may not have its newest name yet, so of the listed names the last one that is
 * there counts. A copy lists the old name too, but has a name of its own, so it is never taken.
 */
async function whereNow(entry: RecentWorkspace): Promise<{ entry: RecentWorkspace; present: boolean }> {
  let there: WorkspaceFile | undefined | "broken" | "unreachable";
  try {
    there = await readJson(workspacePaths(entry.path).file, WorkspaceFile);
  } catch (error) {
    there = error instanceof KinemateError ? "broken" : "unreachable";
  }
  if (there === "broken") {
    looked.delete(entry.path);
    return { entry, present: true };
  }
  if (there === "unreachable") {
    looked.delete(entry.path);
    return { entry, present: await exists(workspacePaths(entry.path).file) };
  }
  if (there && holds(entry, there.id)) {
    looked.delete(entry.path);
    return { entry, present: true };
  }
  const fileExists = there !== undefined;
  if (Date.now() - (looked.get(entry.path) ?? -Infinity) < LOOK_AGAIN) return { entry, present: fileExists };
  looked.set(entry.path, Date.now());
  const [parent, was] = [path.dirname(entry.path), path.basename(entry.path)];
  const beside = (await readFolder(parent).catch(() => [])).filter(({ name }) => name !== was && isWorkspaceFolder(name));
  for (const { name } of beside) {
    const folder = path.join(parent, name);
    const file = await readJson(workspacePaths(folder).file, WorkspaceFile).catch(() => undefined);
    if (!file || !holds(entry, file.id) || !file.folders?.includes(was)) continue;
    if (file.folders.findLast((listed) => beside.some((each) => each.name === listed)) !== name) continue;
    const { recentWorkspaces } = await updateSettings((settings) => {
      // Opened by its new path already: that entry stands for it.
      const taken = settings.recentWorkspaces.some(({ path: known }) => known === folder);
      return taken ? settings : { ...settings, recentWorkspaces: settings.recentWorkspaces.map((each) => (each.id === entry.id ? { ...each, path: folder } : each)) };
    });
    const moved = recentWorkspaces.find(({ id }) => id === entry.id) ?? entry;
    return { entry: moved, present: moved.path === folder || fileExists };
  }
  return { entry, present: fileExists };
}
