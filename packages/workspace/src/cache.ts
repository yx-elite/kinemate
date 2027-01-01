import { randomUUID } from "node:crypto";
import { mkdir, open, rm } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { CACHE_RECIPE, ModelFile, PartsFile, RevisionFile, type Shape, TreeFile } from "@kinemate/schema";
import type { z } from "zod";
import { InvalidFileError } from "./errors.ts";
import { exists } from "./fs/exists.ts";
import { fileCache, type FileStamp, sameStamp, statStamp } from "./fs/file-cache.ts";
import { publishFolder } from "./fs/publish-folder.ts";
import { readFolder } from "./fs/read-folder.ts";
import { type FileSchema, readJson, readJsonWithText } from "./fs/read-json.ts";
import { formatJson } from "./fs/write-json-safely.ts";
import { assertStillMine, type HeldLock, writeAsBuilder, writeTextAsBuilder } from "./lock/lock.ts";
import { newerIn, unlessNewer } from "./newer.ts";
import { type ModulePaths, modulePaths } from "./paths.ts";

/** The files in a revision's cache folder, each with its shape. */
const CACHE_FILES = {
  tree: { shape: TreeFile, file: "tree" },
  parts: { shape: PartsFile, file: "parts" },
  model: { shape: ModelFile, file: "model" },
} as const;
export type CacheKind = keyof typeof CACHE_FILES;
type CacheShape<K extends CacheKind> = z.infer<(typeof CACHE_FILES)[K]["shape"]>;

/** The damaged cache files already reported, so a screen that asks again and again doesn't fill the log. */
const reported = new Set<string>();

/** Bounded LRU caches for large JSON cache files (`parts.json` and `tree.json`), expiring after 3 min idle. `model.json` always reads fresh. */
const CACHE_IDLE_MS = 3 * 60_000;
const partsCache = fileCache<PartsFile>("kinemate.cache.parts", 2, { idleMs: CACHE_IDLE_MS });
const treeCache = fileCache<{ data: TreeFile; text: string }>("kinemate.cache.tree", 4, { idleMs: CACHE_IDLE_MS });

/** A cache file, or undefined when it is missing or damaged: cut short, or of another shape. A file a newer Kinemate wrote still fails. */
async function readCacheFile<S extends FileSchema>(file: string, shape: S): Promise<{ data: z.infer<S>; text: string } | undefined> {
  try {
    return await readJsonWithText(file, shape);
  } catch (error) {
    if (!(error instanceof InvalidFileError)) throw error;
    if (!reported.has(file)) console.error("Kinemate can't read a cache file, so it counts as missing and is made again:", error.message);
    reported.add(file);
    return undefined;
  }
}

const matchesRevision = (revision: RevisionFile | undefined, found: { sha256: string; recipe: number } | undefined, recipe: number): boolean =>
  Boolean(revision && found && found.sha256 === revision.sha256 && found.recipe === recipe);

/**
 * Which recipe's cache to read `kind` from: this Kinemate's own. A newer Kinemate that builds deletes the older ones, and
 * nobody can make this one's again in a module only a newer one may change. So there, the newest recipe is read (`ifReadable`).
 */
async function recipeToRead(root: string, moduleId: string, revisionId: string, kind: CacheKind): Promise<number> {
  const paths = modulePaths(root, moduleId);
  if (await exists(paths.revisionCache(revisionId)[CACHE_FILES[kind].file])) return CACHE_RECIPE;
  const recipes = (await readFolder(path.join(paths.cache, revisionId))).map(({ name }) => Number(/^r(\d+)$/.exec(name)?.[1] ?? 0));
  const newest = Math.max(CACHE_RECIPE, ...recipes);
  return newest > CACHE_RECIPE && (await newerIn(root, moduleId)) ? newest : CACHE_RECIPE;
}

/** A file of a newer recipe counts as missing when it says nothing this Kinemate can read. One of its own recipe fails, as any file of a newer Kinemate. */
const ifReadable = <T>(recipe: number, read: Promise<T>): Promise<T | undefined> => (recipe === CACHE_RECIPE ? read : unlessNewer(read, undefined));

/**
 * Reads one cache file of revision `revisionId`. Null when it is missing, when it can't be read, or
 * when it was made from another STEP file or by another recipe, such as after someone copied
 * folders by hand. Then it is made again: a cache file only repeats what the STEP file holds.
 */
export async function readCache<K extends CacheKind>(root: string, moduleId: string, revisionId: string, kind: K): Promise<CacheShape<K> | null> {
  const recipe = await recipeToRead(root, moduleId, revisionId, kind);
  const target = modulePaths(root, moduleId).revisionCache(revisionId, recipe)[CACHE_FILES[kind].file];
  const load =
    kind === "parts"
      ? partsCache.read(target, async () => (await readCacheFile(target, PartsFile))?.data)
      : kind === "tree"
        ? treeCache.read(target, () => readCacheFile(target, TreeFile)).then((entry) => entry?.data)
        : readCacheFile(target, ModelFile).then((entry) => entry?.data);
  const [revision, found] = await Promise.all([readRevision(root, moduleId, revisionId), ifReadable<CacheShape<CacheKind> | undefined>(recipe, load)]);
  return matchesRevision(revision, found, recipe) ? (found as CacheShape<K>) : null;
}

/**
 * Like `readCache` for `tree`, returning the validated JSON text directly from cache so HTTP routes
 * don't re-stringify a multi-MB tree on every request. Null when missing, damaged, or stale.
 */
export async function readCacheText(root: string, moduleId: string, revisionId: string, kind: "tree"): Promise<string | null> {
  const recipe = await recipeToRead(root, moduleId, revisionId, kind);
  const target = modulePaths(root, moduleId).revisionCache(revisionId, recipe)[CACHE_FILES[kind].file];
  const [revision, found] = await Promise.all([readRevision(root, moduleId, revisionId), ifReadable(recipe, treeCache.read(target, () => readCacheFile(target, TreeFile)))]);
  return matchesRevision(revision, found?.data, recipe) ? found!.text : null;
}

/**
 * Saves a cache file of revision `revisionId`, for the builder, in one step. It is written without
 * spaces, because a part list can be tens of MB and only Kinemate reads it. Fails with
 * `LockLostError` after a takeover. Pass `{ checked: true }` only when `data` was just parsed
 * against its shape and never mutated, to skip a duplicate multi-MB Zod pass.
 */
export async function publishCache<K extends CacheKind>(held: HeldLock, revisionId: string, kind: K, data: CacheShape<K>, { checked = false }: { checked?: boolean } = {}): Promise<void> {
  const { shape, file } = CACHE_FILES[kind];
  const target = modulePaths(held.root, held.moduleId).revisionCache(revisionId)[file];
  if (checked) await writeTextAsBuilder(held, target, shape, formatJson(data, true));
  else await writeAsBuilder(held, target, shape, data, { compact: true });
}

/**
 * How many parts a revision's part list places, how many it leaves out, and how long, wide and high
 * the machine is along X, Y and Z, in mm: the box around every placed part, without damaged ones. Null when none is placed.
 */
export type PartCounts = { placed: number; skipped: number; size: [number, number, number] | null };

/** The counts of each part list read so far, by its path, with the file stamp they came from. */
const counted = new Map<string, { stamp: FileStamp; counts: PartCounts | null }>();

/**
 * A shape this many times longer than its volume spreads is damaged. A STEP file can hold a face or an edge that runs off for
 * metres: a fuse of 20 mm then gets a box of 200 m. A real part stays far under it, such as a long air hose with its clamps, at 39.
 */
const RUNS_OFF = 500;

/** Whether the shape's box says nothing about its size, because the shape is damaged. */
function runsOff({ box, moments: [least, middle, most], volume }: Shape): boolean {
  const longest = Math.max(...([0, 1, 2] as const).map((axis) => box[1][axis] - box[0][axis]));
  // How far the volume lies from its middle along the longest main axis, as a standard deviation.
  const spread = Math.sqrt(Math.max(0, middle + most - least) / 2 / volume);
  return spread > 0 && longest > RUNS_OFF * spread;
}

/** The size of the box around every placed part whose shape is whole, or null when there is none. */
function sizeOf({ parts, shapes }: PartsFile): PartCounts["size"] {
  const damaged = new Set(Object.keys(shapes).filter((key) => runsOff(shapes[key])));
  const whole = parts.filter(({ shape }) => !damaged.has(shape));
  if (whole.length === 0) return null;
  const low = [Infinity, Infinity, Infinity];
  const high = [-Infinity, -Infinity, -Infinity];
  for (const { box } of whole) {
    for (const axis of [0, 1, 2] as const) {
      low[axis] = Math.min(low[axis], box[0][axis]);
      high[axis] = Math.max(high[axis], box[1][axis]);
    }
  }
  return [high[0] - low[0], high[1] - low[1], high[2] - low[2]];
}

/**
 * The counts of revision `revisionId`'s part list, or null until it is made. A part list can be
 * tens of MB and screens ask often, so the file is read again only once its size or time changed.
 */
export async function readPartCounts(root: string, moduleId: string, revisionId: string): Promise<PartCounts | null> {
  const file = modulePaths(root, moduleId).revisionCache(revisionId, await recipeToRead(root, moduleId, revisionId, "parts")).parts;
  const stamp = await statStamp(file).catch(() => undefined);
  if (!stamp) return null;
  const known = counted.get(file);
  if (known && sameStamp(known.stamp, stamp)) return known.counts;
  const parts = await readCache(root, moduleId, revisionId, "parts");
  const counts = parts && { placed: parts.parts.length, skipped: parts.skipped.length, size: sizeOf(parts) };
  counted.set(file, { stamp, counts });
  return counts;
}

/**
 * Publishes the finished 3D files in `folder`, for the builder, as the revision's model folder in
 * one step. Its model.json must be written last. A model folder that doesn't match the revision,
 * such as one copied by hand, goes first: `readCache` ignores it, so it would block every new one.
 * False when another job published a matching one first. Fails with `LockLostError` after a
 * takeover.
 */
export async function publishModel(held: HeldLock, revisionId: string, folder: string): Promise<boolean> {
  await assertStillMine(held);
  const target = modulePaths(held.root, held.moduleId).revisionCache(revisionId).modelFolder;
  // Only the builder writes here, so nothing publishes between this check and the publish.
  if (!(await readCache(held.root, held.moduleId, revisionId, "model"))) await rm(target, { recursive: true, force: true });
  return publishFolder(folder, target, () => assertStillMine(held));
}

/** The 3D files of a revision: the full model, and the simpler one for parts far from the camera. */
export const MODEL_FILES = ["model.glb", "model-far.glb"] as const;
export type ModelFileName = (typeof MODEL_FILES)[number];

/** Which size in model.json belongs to each 3D file. */
const RECORDED = { "model.glb": "model", "model-far.glb": "far" } as const satisfies Record<ModelFileName, string>;

/**
 * One of revision `revisionId`'s 3D files, as a stream for the browser, with its size and when its
 * model was made. Null until it is made, or when its model.json doesn't match the revision.
 *
 * The browser keeps a file for good under an address named by `madeAt`, so `madeAt` must surely
 * belong to these bytes. A model made again in the moment between reading model.json and opening
 * the file would pair the new bytes with the old time. So the file is opened first and model.json
 * read again: `madeAt` is null unless both reads agree and the size is the one model.json gives.
 */
export async function openModelFile(
  root: string,
  moduleId: string,
  revisionId: string,
  name: ModelFileName,
): Promise<{ stream: ReadableStream<Uint8Array>; bytes: number; madeAt: string | null } | null> {
  const before = await readCache(root, moduleId, revisionId, "model");
  if (!before) return null;
  const file = path.join(modulePaths(root, moduleId).revisionCache(revisionId, before.recipe).modelFolder, name);
  const handle = await open(file).catch(() => null);
  if (!handle) return null;
  try {
    const found = await handle.stat();
    if (!found.isFile()) {
      await handle.close();
      return null;
    }
    const after = await readCache(root, moduleId, revisionId, "model");
    const sure = after?.madeAt === before.madeAt && before.files[RECORDED[name]] === found.size;
    return { stream: Readable.toWeb(handle.createReadStream()) as ReadableStream<Uint8Array>, bytes: found.size, madeAt: sure ? before.madeAt : null };
  } catch (error) {
    // Nobody reads it now, and Windows can't delete a file that stays open.
    await handle.close();
    throw error;
  }
}

/**
 * A new, empty job folder in the revision's cache, for the builder, where the job's job.json beats
 * so teammates see it. Nothing else goes there: the worker runs in `makeLocalJobFolder()`. The job
 * deletes it when it ends.
 */
export async function makeJobFolder(held: HeldLock, revisionId: string): Promise<string> {
  await assertStillMine(held);
  const folder = modulePaths(held.root, held.moduleId).revisionCache(revisionId).job(randomUUID());
  await mkdir(folder, { recursive: true });
  return folder;
}

/** The revision's revision.json, or undefined when it doesn't exist. */
export function readRevision(root: string, moduleId: string, revisionId: string): Promise<RevisionFile | undefined> {
  return readJson(modulePaths(root, moduleId).revision(revisionId).file, RevisionFile);
}

/**
 * Every folder inside the cache folders of a module's revisions, for this Kinemate's recipe: job
 * folders, folders a publish is filling, and the published model. `name` tells them apart.
 */
export async function foldersInCache(paths: ModulePaths): Promise<{ revision: string; name: string; folder: string }[]> {
  const found: { revision: string; name: string; folder: string }[] = [];
  for (const revision of await readFolder(paths.cache)) {
    if (!revision.isDirectory()) continue;
    const recipe = paths.revisionCache(revision.name).folder;
    for (const entry of await readFolder(recipe)) {
      if (entry.isDirectory()) found.push({ revision: revision.name, name: entry.name, folder: path.join(recipe, entry.name) });
    }
  }
  return found;
}
