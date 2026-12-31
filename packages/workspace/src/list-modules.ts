import { stat } from "node:fs/promises";
import path from "node:path";
import { type BrokenModule, ModuleFile, type ModuleSummary } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { KinemateError, NewerFormatError } from "./errors.ts";
import { statStamp } from "./fs/file-cache.ts";
import { readFolder } from "./fs/read-folder.ts";
import { readJson } from "./fs/read-json.ts";
import { newerIn } from "./newer.ts";
import { modulePaths, workspacePaths } from "./paths.ts";
import { currentRevision } from "./revisions.ts";

type Listed<M> = { module: M } | { broken: BrokenModule };

async function readModuleEntries<M extends { id: string; name: string }>(
  root: string,
  build: (folder: string, file: ModuleFile) => Promise<M> | M,
): Promise<{ modules: M[]; broken: BrokenModule[] }> {
  const folders = (await readFolder(workspacePaths(root).modules)).filter((entry) => entry.isDirectory() && !entry.name.startsWith("."));
  const listed = await Promise.all(
    folders.map(async (entry): Promise<Listed<M>> => {
      try {
        const file = await readJson(modulePaths(root, entry.name).file, ModuleFile);
        if (!file) return { broken: { folder: entry.name, problem: t("errors.notAModule") } };
        return { module: await build(entry.name, file) };
      } catch (error) {
        if (error instanceof KinemateError) return { broken: { folder: entry.name, problem: error.message, ...(error instanceof NewerFormatError && { newer: true }) } };
        throw error;
      }
    }),
  );
  return {
    modules: listed
      .flatMap((item) => ("module" in item ? [item.module] : []))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" })),
    broken: listed.flatMap((item) => ("broken" in item ? [item.broken] : [])),
  };
}

/** Lightweight module id and name list, skipping revision and mtime scans. Used by builder polling and desktop tabs. */
export function listModuleNames(root: string): Promise<{ modules: { id: string; name: string }[]; broken: BrokenModule[] }> {
  return readModuleEntries(root, (folder, file) => ({ id: folder, name: file.name }));
}

/** Every module in a workspace, sorted by name. A module.json that can't be read is reported in `broken`, never fatal. */
export function listModules(root: string): Promise<{ modules: ModuleSummary[]; broken: BrokenModule[] }> {
  return readModuleEntries(root, async (folder, file) => {
    // One slow or locked file is no reason to fail the list: taking the lock looks again, and never guesses.
    const [revision, newer] = await Promise.all([currentRevision(root, folder), newerIn(root, folder).catch(() => null)]);
    return { id: folder, name: file.name, revision, updatedAt: await lastChange(root, folder, revision), ...(newer && { newer }) };
  });
}

async function watchedFiles(root: string, folder: string, latest: string | null, also: string[] = []): Promise<string[]> {
  const paths = modulePaths(root, folder);
  const versions = (await readFolder(paths.versions).catch(() => [])).map((entry) => path.join(paths.versions, entry.name));
  return [paths.file, paths.look, paths.placement, paths.motion, paths.current, paths.versions, ...versions, ...(latest ? [paths.revision(latest).file, paths.revisionCache(latest).model] : []), ...also];
}

/**
 * When anything in the module last changed: the newest of its own files, its STEP file, which one
 * it is on, that one's 3D model once it is made, its versions folder, which changes as a version is saved, and
 * each version's own folder, which changes as its note is written or the version is deleted.
 * Files it doesn't have yet are left out; module.json is always there. `also` adds more files or folders to look at.
 */
async function lastChange(root: string, folder: string, latest: string | null, also: string[] = []): Promise<string> {
  const files = await watchedFiles(root, folder, latest, also);
  const times = await Promise.all(files.map((file) => stat(file).then((info) => info.mtimeMs, () => 0)));
  return new Date(Math.max(...times)).toISOString();
}

/**
 * High-resolution file stamp of a module's share-relevant files (inodes, sizes, nanosecond mtimes),
 * so short-lived caches like the Share window invalidate immediately even on same-millisecond writes.
 */
export async function moduleFilesStamp(root: string, moduleId: string): Promise<string> {
  const files = await watchedFiles(root, moduleId, await currentRevision(root, moduleId).catch(() => null));
  const stamps = await Promise.all(files.map((file) => statStamp(file).catch(() => undefined)));
  return stamps.map((s) => (s ? `${s.dev}:${s.ino}:${s.size}:${s.mtimeNs}` : "-")).join("|");
}

/**
 * When anything a teammate sees of the module last changed: what `updatedAt` covers, and its
 * history and proposals too. A teammate's screen asks for it every few seconds while someone else builds, and
 * reads the module again when it moves. Fastener answers live in look.json, so they count.
 */
export async function moduleChangedAt(root: string, moduleId: string): Promise<string> {
  return lastChange(root, moduleId, await currentRevision(root, moduleId), [modulePaths(root, moduleId).history, modulePaths(root, moduleId).proposals]);
}
