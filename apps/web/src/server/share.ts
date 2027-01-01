import { createHash } from "node:crypto";
import path from "node:path";
import { cyclesOf, SHARE_ENDING, type SharedFile, type SharePreview, type ShareRequest, styledBy, VIDEO_ENDING } from "@kinemate/schema";
import { cycleGone, cyclesOut, filmPlayback, leavesNothing, type MachineToShare, nameIn, pathsIn, previewPlayback, shareMachine, sizeOf, toursOut } from "@kinemate/share";
import { assertKnown, CycleGoneError, type ModelFileName, moduleFilesStamp, NothingToShareError, openMachine, saveExport } from "@kinemate/workspace";
import type { ModuleRef } from "./module-ref";

/** The page of a shared file, as `share-player/build.mjs` built it. The helper always runs in the web app's own folder. */
const PLAYER = path.join(process.cwd(), ".share-player");

type Opened = {
  model: Uint8Array;
  revision: string;
  machine: MachineToShare;
  paths: () => Promise<readonly string[]>;
};
type CachedOpen = { stamp: string; opened: Promise<Opened>; timer?: ReturnType<typeof setTimeout> };

const SHARE_CACHE = Symbol.for("kinemate.share.open");
const SHARE_TTL = 10_000;
const SHARE_MAX = 2;

const openCache = (): Map<string, CachedOpen> => {
  const store = globalThis as { [SHARE_CACHE]?: Map<string, CachedOpen> };
  store[SHARE_CACHE] ??= new Map();
  return store[SHARE_CACHE];
};

function dropEntry(cache: Map<string, CachedOpen>, key: string) {
  const existing = cache.get(key);
  if (!existing) return;
  if (existing.timer) clearTimeout(existing.timer);
  cache.delete(key);
}

function armDrop(cache: Map<string, CachedOpen>, key: string, entry: CachedOpen) {
  if (entry.timer) clearTimeout(entry.timer);
  entry.timer = setTimeout(() => dropEntry(cache, key), SHARE_TTL);
  entry.timer.unref();
}

/**
 * The machine `version` says, apart from its model and the STEP file it belongs to.
 * Cached very briefly (and dropped via an unref'd timer started once open completes so large GLB
 * buffers are freed quickly without expiring mid-read on slow drives) while validated against the
 * module's file stamp, coalescing concurrent preview/page/size requests.
 */
async function open({ root, moduleId }: ModuleRef, version: string | null, file: ModelFileName): Promise<Opened> {
  const key = JSON.stringify([root, moduleId, version, file]);
  const stamp = await moduleFilesStamp(root, moduleId);
  const cache = openCache();
  const hit = cache.get(key);
  if (hit && hit.stamp === stamp) {
    if (hit.timer) armDrop(cache, key, hit);
    cache.delete(key);
    cache.set(key, hit);
    return hit.opened;
  }
  if (hit) dropEntry(cache, key);
  while (cache.size >= SHARE_MAX) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    dropEntry(cache, oldest);
  }
  const opened = openMachine(root, moduleId, version, file).then(({ model, revision, ...machine }) => {
    let cachedPaths: Promise<readonly string[]> | undefined;
    return {
      model,
      revision,
      machine,
      paths: () => (cachedPaths ??= pathsIn(model)),
    };
  });
  const entry: CachedOpen = { stamp, opened };
  cache.set(key, entry);
  opened.then(
    () => {
      if (cache.get(key) === entry) armDrop(cache, key, entry);
    },
    () => {
      if (cache.get(key) === entry) dropEntry(cache, key);
    },
  );
  return opened;
}

/** What there is to choose from, and what the player gets with these choices: the preview shows it without opening again. */
export async function previewShare(module: ModuleRef, asked: ShareRequest): Promise<SharePreview> {
  const { machine, revision, paths } = await open(module, asked.version, "model-far.glb");
  const { motion, look } = machine.machine;
  const cycles = cyclesOf(motion);
  const partPaths = await paths();
  return {
    machine: createHash("sha256").update(JSON.stringify([revision, machine])).digest("base64url"),
    moves: cyclesOut(machine, asked).some(({ steps }) => steps.length > 0),
    cycles: cycles.map((cycle) => ({ id: cycle.id, name: nameIn(machine, cycle) })),
    views: (look.views ?? []).map(({ id, name }) => ({ id, name })),
    empty: leavesNothing(machine, partPaths, asked),
    playback: previewPlayback(machine, partPaths, asked),
    film: { revision, playback: filmPlayback(machine, asked), style: styledBy(look.style), tours: toursOut(machine, asked) },
  };
}

/** The whole file these choices make, piece by piece. The `preview` holds the simpler model, so it opens fast. */
async function pageOf(module: ModuleRef, asked: ShareRequest, signal: AbortSignal, preview = false): Promise<AsyncGenerator<string>> {
  const { machine, model, paths } = await open(module, asked.version, preview || asked.choices.detail === "smaller" ? "model-far.glb" : "model.glb");
  // While you still choose, most questions are out of date by now.
  signal.throwIfAborted();
  if (!preview && cycleGone(machine, asked)) throw new CycleGoneError();
  if (!preview && leavesNothing(machine, await paths(), asked)) throw new NothingToShareError();
  return shareMachine({ machine, model, asked, player: PLAYER, preview });
}

/** The file as a page, for the Share window's preview. */
export const previewPage = (module: ModuleRef, asked: ShareRequest, signal: AbortSignal) => pageOf(module, asked, signal, true);

/** How big the file would be: it is made in full and counted, and kept nowhere. */
export const shareSize = async (module: ModuleRef, asked: ShareRequest, signal: AbortSignal) => sizeOf(await pageOf(module, asked, signal));

/** Saves the file in the workspace's exports folder. Nothing stays there when `signal` stops it. */
export const saveShare = async (module: ModuleRef, asked: ShareRequest, name: string, signal: AbortSignal): Promise<SharedFile> =>
  saveExport(module.root, { name, ending: SHARE_ENDING }, await pageOf(module, asked, signal), signal);

/** Saves a video the Share window recorded, beside the shared files. Nothing stays there when `signal` stops it. As for a file, not when a newer Kinemate saved the module: the video may not show all of it. */
export async function saveVideo({ root, moduleId }: ModuleRef, name: string, video: AsyncIterable<Uint8Array>, signal: AbortSignal): Promise<SharedFile> {
  await assertKnown(root, moduleId);
  return saveExport(root, { name, ending: VIDEO_ENDING }, video, signal);
}
