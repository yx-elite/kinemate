import { randomUUID } from "node:crypto";
import { mkdir, rm } from "node:fs/promises";
import { CACHE_RECIPE, ModelFile, PartsFile, RevisionFile, TreeFile } from "@kinemate/schema";
import type { z } from "zod";
import { readJson } from "./fs/read-json.ts";
import { writeJsonSafely } from "./fs/write-json-safely.ts";
import { assertStillMine, type HeldLock } from "./lock/lock.ts";
import { modulePaths } from "./paths.ts";

/** The files in a revision's cache folder, each with its shape. */
const CACHE_FILES = {
  tree: { shape: TreeFile, file: "tree" },
  parts: { shape: PartsFile, file: "parts" },
  model: { shape: ModelFile, file: "model" },
} as const;
export type CacheKind = keyof typeof CACHE_FILES;
type CacheShape<K extends CacheKind> = z.infer<(typeof CACHE_FILES)[K]["shape"]>;

/**
 * Reads one cache file of revision `revisionId`. Null when it is missing, or when it was made from
 * another STEP file or by another recipe, such as after someone copied folders by hand. Then it is
 * made again.
 */
export async function readCache<K extends CacheKind>(root: string, moduleId: string, revisionId: string, kind: K): Promise<CacheShape<K> | null> {
  const paths = modulePaths(root, moduleId);
  const { shape, file } = CACHE_FILES[kind];
  const [revision, found] = await Promise.all([readJson(paths.revision(revisionId).file, RevisionFile), readJson(paths.revisionCache(revisionId)[file], shape)]);
  const current = revision && found && found.sha256 === revision.sha256 && found.recipe === CACHE_RECIPE;
  return current ? (found as CacheShape<K>) : null;
}

/** Saves a cache file of revision `revisionId`, for the builder, in one step. Fails with `LockLostError` after a takeover. */
export async function publishCache<K extends CacheKind>(held: HeldLock, revisionId: string, kind: K, data: CacheShape<K>): Promise<void> {
  const { shape, file } = CACHE_FILES[kind];
  await assertStillMine(held);
  await writeJsonSafely(modulePaths(held.root, held.moduleId).revisionCache(revisionId)[file], shape, data);
}

/** The revision's revision.json, or undefined when it doesn't exist. */
export function readRevision(root: string, moduleId: string, revisionId: string): Promise<RevisionFile | undefined> {
  return readJson(modulePaths(root, moduleId).revision(revisionId).file, RevisionFile);
}

/** A new, empty job folder in the revision's cache, for the builder. The job deletes it when it ends. */
export async function makeJobFolder(held: HeldLock, revisionId: string): Promise<string> {
  await assertStillMine(held);
  const folder = modulePaths(held.root, held.moduleId).revisionCache(revisionId).job(randomUUID());
  await mkdir(folder, { recursive: true });
  return folder;
}

export function removeJobFolder(folder: string): Promise<void> {
  return rm(folder, { recursive: true, force: true });
}
