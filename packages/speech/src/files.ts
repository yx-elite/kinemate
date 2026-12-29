import { readdir, rm, stat } from "node:fs/promises";
import path from "node:path";
import { downloadFile, localDataFolder, PART } from "@kinemate/workspace";
import { type ModelFile, modelUrl, SPEECH_MODELS, VAD_MODEL } from "./catalog.ts";

/** Where speech models are downloaded, one folder per model. They are big (up to 900 MB) and belong to this computer. */
export const speechModelsFolder = () => path.join(localDataFolder(), "speech-models");

/** Where a model's file is once downloaded. */
export const modelPath = (model: ModelFile) => path.join(speechModelsFolder(), model.id, model.file);

/** Whether this model's file is here, whole. A file of the wrong size is a broken one. */
export async function isInstalled(model: ModelFile): Promise<boolean> {
  const found = await stat(modelPath(model)).catch(() => null);
  return found?.isFile() === true && found.size === model.size;
}

/** The ids of the models downloaded to this computer. */
export async function installedModels(models: readonly ModelFile[] = SPEECH_MODELS): Promise<Set<string>> {
  const here = await Promise.all(models.map(async (model) => ((await isInstalled(model)) ? [model.id] : [])));
  return new Set(here.flat());
}

/** Deletes a model's folder. Deleting one that is not here is fine. */
export async function deleteModelFiles(model: ModelFile): Promise<void> {
  await rm(path.join(speechModelsFolder(), model.id), { recursive: true, force: true });
}

/**
 * Deletes what downloads left that never ended, such as when Kinemate was closed in the middle of one. Call
 * it when the helper starts, before any download.
 */
export async function removeUnfinishedDownloads(): Promise<void> {
  const files = await readdir(speechModelsFolder(), { recursive: true }).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
  await Promise.all(files.filter((file) => file.endsWith(PART)).map((file) => rm(path.join(speechModelsFolder(), file), { force: true })));
}

type DownloadOptions = {
  /** Hears how many bytes came so far, and how many there are in all. */
  onProgress?: (done: number, total: number) => void;
  signal?: AbortSignal;
  /** Another server with the same paths, for tests. */
  host?: string;
};

/** Downloads a model, whole or not at all (`downloadFile`). One the app was closed in the middle of is for `removeUnfinishedDownloads`. */
export function downloadModel(model: ModelFile, { onProgress, signal, host }: DownloadOptions = {}): Promise<void> {
  return downloadFile({ url: modelUrl(model, host), size: model.size, sha256: model.sha256 }, modelPath(model), { onProgress: (done) => onProgress?.(done, model.size), signal });
}

const FETCHING = Symbol.for("kinemate.pause-finder-download");

/**
 * Downloads the pause finder when it is not here yet. It is small, and every model on this computer
 * that can't write as you speak needs it to show words while you talk. One download at a time, even
 * when the Voice page and a dictation ask together. Kept on globalThis, because Next.js may load this
 * file more than once.
 */
export function fetchPauseFinder(): Promise<void> {
  const global = globalThis as { [FETCHING]?: Promise<void> };
  global[FETCHING] ??= (async () => {
    if (!(await isInstalled(VAD_MODEL))) await downloadModel(VAD_MODEL);
  })().finally(() => (global[FETCHING] = undefined));
  return global[FETCHING];
}
