import { rm } from "node:fs/promises";
import path from "node:path";
import { CACHE_RECIPE } from "@kinemate/schema";
import { foldersInCache } from "./cache.ts";
import { readFolder } from "./fs/read-folder.ts";
import { removeUnfinished } from "./fs/numbered-folders.ts";
import { PUBLISHING_PREFIX } from "./fs/publish-folder.ts";
import type { HeldLock } from "./lock/lock.ts";
import { JOB_PREFIX, type ModulePaths, modulePaths } from "./paths.ts";
import { removeImportLeftovers } from "./revisions.ts";
import { proposalsIn } from "./proposals.ts";
import { removeVersionLeftovers } from "./versions.ts";

/**
 * Deletes what cancelled or crashed imports, saves, proposals and jobs left in a module, and cache files made
 * by an older recipe. Only the builder writes into a module, so call it right after you become the
 * builder: then nobody else can still be writing.
 */
export async function cleanLeftovers(held: HeldLock): Promise<void> {
  const paths = modulePaths(held.root, held.moduleId);
  await Promise.all([removeImportLeftovers(paths), removeVersionLeftovers(paths), removeUnfinished(proposalsIn(paths)), removeCacheLeftovers(paths)]);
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
  // Each one is tried, so one that can't go, such as a file another computer still has open, never keeps the rest.
  const removed = await Promise.allSettled(leftovers.map((leftover) => rm(leftover, { recursive: true, force: true })));
  const failed = removed.find((result) => result.status === "rejected");
  if (failed) throw failed.reason;
}
