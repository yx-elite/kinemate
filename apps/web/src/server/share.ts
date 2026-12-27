import { createHash } from "node:crypto";
import path from "node:path";
import { SHARE_ENDING, liveStyle, type SharedFile, type SharePreview, type ShareRequest, styledBy, toursOf, VIDEO_ENDING } from "@kinemate/schema";
import { filmPlayback, leavesNothing, pathsIn, previewPlayback, shareMachine, sizeOf } from "@kinemate/share";
import { type ModelFileName, NothingToShareError, openMachine, saveExport } from "@kinemate/workspace";
import type { ModuleRef } from "./module-ref";

/** The page of a shared file, as `share-player/build.mjs` built it. The helper always runs in the web app's own folder. */
const PLAYER = path.join(process.cwd(), ".share-player");

/** The machine `version` says, apart from its model and the STEP file it belongs to. */
async function open({ root, moduleId }: ModuleRef, version: string | null, file: ModelFileName) {
  const { model, revision, ...machine } = await openMachine(root, moduleId, version, file);
  return { model, revision, machine };
}

/** What there is to choose from, and what the player gets with these choices: the preview shows it without opening again. */
export async function previewShare(module: ModuleRef, asked: ShareRequest): Promise<SharePreview> {
  const { machine, model, revision } = await open(module, asked.version, "model-far.glb");
  const { motion, look } = machine.machine;
  const paths = await pathsIn(model);
  return {
    machine: createHash("sha256").update(JSON.stringify([revision, machine])).digest("base64url"),
    moves: motion !== null && motion.steps.length > 0,
    views: (look.views ?? []).map(({ id, name }) => ({ id, name })),
    empty: leavesNothing(machine, paths, asked),
    playback: previewPlayback(machine, paths, asked),
    film: { revision, playback: filmPlayback(machine, asked), style: liveStyle(styledBy(look.style)), tours: toursOf(look) },
  };
}

/** The whole file these choices make, piece by piece. The `preview` holds the simpler model, so it opens fast. */
async function pageOf(module: ModuleRef, asked: ShareRequest, signal: AbortSignal, preview = false): Promise<AsyncGenerator<string>> {
  const { machine, model } = await open(module, asked.version, preview || asked.choices.detail === "smaller" ? "model-far.glb" : "model.glb");
  // While you still choose, most questions are out of date by now.
  signal.throwIfAborted();
  if (!preview && leavesNothing(machine, await pathsIn(model), asked)) throw new NothingToShareError();
  return shareMachine({ machine, model, asked, player: PLAYER, preview });
}

/** The file as a page, for the Share window's preview. */
export const previewPage = (module: ModuleRef, asked: ShareRequest, signal: AbortSignal) => pageOf(module, asked, signal, true);

/** How big the file would be: it is made in full and counted, and kept nowhere. */
export const shareSize = async (module: ModuleRef, asked: ShareRequest, signal: AbortSignal) => sizeOf(await pageOf(module, asked, signal));

/** Saves the file in the workspace's exports folder. Nothing stays there when `signal` stops it. */
export const saveShare = async (module: ModuleRef, asked: ShareRequest, name: string, signal: AbortSignal): Promise<SharedFile> =>
  saveExport(module.root, { name, ending: SHARE_ENDING }, await pageOf(module, asked, signal), signal);

/** Saves a video the Share window recorded, beside the shared files. Nothing stays there when `signal` stops it. */
export const saveVideo = ({ root }: ModuleRef, name: string, video: AsyncIterable<Uint8Array>, signal: AbortSignal): Promise<SharedFile> => saveExport(root, { name, ending: VIDEO_ENDING }, video, signal);
