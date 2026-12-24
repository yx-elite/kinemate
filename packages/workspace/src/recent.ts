import type { RecentWorkspace } from "@kinemate/schema";
import { WorkspaceNotFoundError } from "./errors.ts";
import { exists } from "./fs/exists.ts";
import { workspacePaths } from "./paths.ts";
import { loadSettings, updateSettings } from "./settings-store.ts";

const MAX_RECENT = 100;
const MAX_RECENT_MODULES = 300;

/** Puts a workspace at the top of the recent list, and its module `moduleId` at the top of the modules you opened. Keeps at most 100 workspaces and 300 modules, each once. */
export async function addRecent(id: string, root: string, moduleId?: string): Promise<void> {
  const lastOpenedAt = new Date().toISOString();
  await updateSettings((settings) => ({
    ...settings,
    ...(moduleId !== undefined && {
      recentModules: [{ workspaceId: id, moduleId, lastOpenedAt }, ...settings.recentModules.filter((entry) => entry.workspaceId !== id || entry.moduleId !== moduleId)].slice(0, MAX_RECENT_MODULES),
    }),
    recentWorkspaces: [
      { id, path: root, lastOpenedAt },
      // The same folder can come back with a new id when it was made again, so match on both.
      ...settings.recentWorkspaces.filter((entry) => entry.id !== id && entry.path !== root),
    ].slice(0, MAX_RECENT),
  }));
}

/**
 * The recent list, newest first. Workspaces whose folder is gone are hidden but kept, so a network
 * drive that comes back shows its workspaces again.
 */
export async function listRecent(): Promise<RecentWorkspace[]> {
  const { recentWorkspaces } = await loadSettings();
  const present = await Promise.all(recentWorkspaces.map((entry) => exists(workspacePaths(entry.path).file)));
  return recentWorkspaces
    .filter((_, index) => present[index])
    .sort((a, b) => b.lastOpenedAt.localeCompare(a.lastOpenedAt));
}

/** Takes a workspace off the recent list. Its folder is never touched. */
export async function removeRecent(id: string): Promise<void> {
  await updateSettings((settings) => ({ ...settings, recentWorkspaces: settings.recentWorkspaces.filter((entry) => entry.id !== id) }));
}

/** Empties the recent list. No folder is touched. */
export async function clearRecent(): Promise<void> {
  await updateSettings((settings) => ({ ...settings, recentWorkspaces: [] }));
}

/** The folder of a workspace on the recent list. */
export async function findWorkspacePath(id: string): Promise<string> {
  const entry = (await loadSettings()).recentWorkspaces.find((candidate) => candidate.id === id);
  if (!entry) throw new WorkspaceNotFoundError();
  return entry.path;
}
