import { rm } from "node:fs/promises";
import path from "node:path";
import { CACHE_RECIPE } from "@kinemate/schema";
import { foldersInCache } from "./cache.ts";
import { readFolder } from "./fs/read-folder.ts";
import { PUBLISHING_PREFIX } from "./fs/publish-folder.ts";
import { retryWhileBusy } from "./fs/retry-while-busy.ts";
import { isTemporary } from "./fs/write-json-safely.ts";
import type { HeldLock } from "./lock/lock.ts";
import { settle } from "./machine.ts";
import { JOB_PREFIX, type ModulePaths, modulePaths } from "./paths.ts";
import { removeImportLeftovers } from "./revisions.ts";
import { removeProposalLeftovers } from "./proposals.ts";
import { removeVersionLeftovers } from "./versions.ts";

/**
 * Finishes a switch to another STEP file that a crash stopped halfway, then deletes what cancelled or crashed
 * imports, saves, proposals and jobs left in a module, files a crash left half-written, and cache files made
 * by an older recipe. Only the builder writes into a module, so call it
 * right after you become the builder: then nobody else can still be writing.
 */
export async function cleanLeftovers(held: HeldLock): Promise<void> {
  const paths = modulePaths(held.root, held.moduleId);
  await settle(held);
  await Promise.all([removeImportLeftovers(paths), removeVersionLeftovers(paths), removeProposalLeftovers(paths), removeCacheLeftovers(paths), removeHalfWritten(paths, held.lock.token)]);
}

/**
 * Job folders, folders a publish left half done, and recipe folders older than this Kinemate's. A
 * newer recipe's folder stays, for a newer Kinemate.
 */
async function removeCacheLeftovers(paths: ModulePaths): Promise<void> {
  const unfinished = (await foldersInCache(paths)).filter(({ name }) => name.startsWith(JOB_PREFIX) || name.startsWith(PUBLISHING_PREFIX));
  const leftovers = unfinished.map(({ folder }) => folder);
  for (const revision of await readFolder(paths.cache)) {
    if (!revision.isDirectory()) continue;
    const folder = path.join(paths.cache, revision.name);
    for (const entry of await readFolder(folder)) {
      const recipe = /^r(\d+)$/.exec(entry.name);
      if (entry.isDirectory() && recipe && Number(recipe[1]) < CACHE_RECIPE) leftovers.push(path.join(folder, entry.name));
    }
  }
  await removeEach(leftovers);
}

/**
 * Files a crash left before their finished text took the old file's place, in every folder the builder writes
 * a file into by itself. The heartbeat of the lock with this `token` beats already, so its file on the way stays.
 */
async function removeHalfWritten(paths: ModulePaths, token: string): Promise<void> {
  const foldersIn = async (parent: string) => (await readFolder(parent)).flatMap((entry) => (entry.isDirectory() ? [entry.name] : []));
  const [versions, revisions] = await Promise.all([foldersIn(paths.versions), foldersIn(paths.cache)]);
  const folders = [paths.root, paths.lockBeats, paths.history, ...versions.map((id) => paths.version(id).folder), ...revisions.map((id) => paths.revisionCache(id).folder)];
  const left = await Promise.all(folders.map(async (folder) => (await readFolder(folder)).flatMap(({ name }) => (isTemporary(name) && !name.startsWith(token) ? [path.join(folder, name)] : []))));
  await removeEach(left.flat());
}

/**
 * Deletes each of `leftovers`, and tries again for a moment while another program holds one, such as a virus scanner on
 * Windows. One that can't go, such as a file another computer still has open, never keeps the rest.
 */
async function removeEach(leftovers: string[]): Promise<void> {
  const removed = await Promise.allSettled(leftovers.map((leftover) => retryWhileBusy(() => rm(leftover, { recursive: true, force: true }), { also: "ENOTEMPTY" })));
  const failed = removed.find((result) => result.status === "rejected");
  if (failed) throw failed.reason;
}
