import type { Dirent } from "node:fs";
import { readdir, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import type { FolderListing, Place } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { FolderNotFoundError, FolderNotReadableError } from "./errors.ts";
import { exists } from "./fs/exists.ts";
import { resolveTypedPath } from "./location.ts";
import { isWorkspaceFolder } from "./paths.ts";
import { loadSettings } from "./settings-store.ts";

/** The folders inside `folder`, for the folder browser. With no folder, it starts in the default folder. */
export async function listFolders(folder?: string): Promise<FolderListing> {
  const target = folder?.trim() ? resolveTypedPath(folder) : await defaultFolder();
  let entries: Dirent[];
  try {
    entries = await readdir(target, { withFileTypes: true });
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT" || code === "ENOTDIR") throw new FolderNotFoundError(target);
    if (code === "EACCES" || code === "EPERM") throw new FolderNotReadableError(target);
    throw error;
  }

  const shown = entries.filter((entry) => !hidden(entry.name));
  const folders = (await Promise.all(shown.map(async (entry) => ((await isFolder(target, entry)) ? entry.name : null))))
    .filter((name) => name !== null)
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }));
  const parent = path.dirname(target);
  return {
    path: target,
    parent: parent === target ? null : parent,
    workspace: isWorkspaceFolder(target),
    folders: folders.map((name) => ({ name, path: path.join(target, name), workspace: isWorkspaceFolder(name) })),
    places: await startingPlaces(),
  };
}

/** Where new workspaces go: the folder from Settings, else Documents, else the home folder. */
export async function defaultFolder(): Promise<string> {
  const home = os.homedir();
  const { defaultFolder: chosen } = await loadSettings();
  for (const candidate of [chosen, path.join(home, "Documents")]) {
    if (candidate && (await exists(candidate))) return candidate;
  }
  return home;
}

// Dot folders are hidden on macOS and Linux. Windows keeps system folders such as $Recycle.Bin.
function hidden(name: string): boolean {
  return name.startsWith(".") || name.startsWith("$");
}

async function isFolder(parent: string, entry: Dirent): Promise<boolean> {
  if (entry.isDirectory()) return true;
  if (!entry.isSymbolicLink()) return false;
  return stat(path.join(parent, entry.name)).then(
    (info) => info.isDirectory(),
    () => false,
  );
}

async function startingPlaces(): Promise<Place[]> {
  const home = os.homedir();
  const folders: Place[] = [
    { label: t("places.home"), path: home, kind: "home" },
    { label: t("places.documents"), path: path.join(home, "Documents"), kind: "folder" },
    { label: t("places.desktop"), path: path.join(home, "Desktop"), kind: "folder" },
  ];
  const present = await Promise.all(folders.map((place) => exists(place.path)));
  return [...folders.filter((_, index) => present[index]), ...(await drives())];
}

async function drives(): Promise<Place[]> {
  if (process.platform === "win32") return windowsDrives();
  if (process.platform === "darwin") return macVolumes();
  return [];
}

async function macVolumes(): Promise<Place[]> {
  const names = await readdir("/Volumes").catch(() => [] as string[]);
  return names.filter((name) => !hidden(name)).map((name) => ({ label: name, path: path.join("/Volumes", name), kind: "drive" }));
}

async function windowsDrives(): Promise<Place[]> {
  const letters = [..."CDEFGHIJKLMNOPQRSTUVWXYZ"];
  // A mapped network drive that is offline can take seconds to answer, so each gets half a second.
  const found = await Promise.all(letters.map((letter) => Promise.race([exists(`${letter}:\\`), sleep(500, false)])));
  return letters.filter((_, index) => found[index]).map((letter) => ({ label: `${letter}:`, path: `${letter}:\\`, kind: "drive" }));
}
