import { createHash } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, rename, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as NodeStream } from "node:stream/web";
import { type ModelFile, modelUrl, SPEECH_MODELS, VAD_MODEL } from "./catalog.ts";
import { SpeechError } from "./errors.ts";

/**
 * Where speech models are downloaded: one folder per model. They are big (up to 900 MB) and belong
 * to this computer, so on Windows they go in Local, never in Roaming, which would copy them to every
 * computer you sign in to. Tests set KINEMATE_HOME to use another folder.
 */
export function speechModelsFolder(): string {
  if (process.env.KINEMATE_HOME) return path.join(process.env.KINEMATE_HOME, "speech-models");
  if (process.platform === "win32") return path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local"), "Kinemate", "speech-models");
  if (process.platform === "darwin") return path.join(os.homedir(), "Library", "Application Support", "Kinemate", "speech-models");
  return path.join(process.env.XDG_DATA_HOME || path.join(os.homedir(), ".local", "share"), "Kinemate", "speech-models");
}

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

type DownloadOptions = {
  /** Hears how many bytes came so far, and how many there are in all. */
  onProgress?: (done: number, total: number) => void;
  signal?: AbortSignal;
  /** Another server with the same paths, for tests. */
  host?: string;
};

/**
 * Downloads a model to `<file>.part`, checking its sha256 as it comes in, then checks its size and
 * hash and only then names it as the real file. So a model file is always whole: a failed or
 * cancelled download deletes its `.part`, and the old file, if any, stays as it was.
 */
export async function downloadModel(model: ModelFile, { onProgress, signal, host }: DownloadOptions = {}): Promise<void> {
  const target = modelPath(model);
  const part = `${target}.part`;
  await mkdir(path.dirname(target), { recursive: true });
  try {
    const response = await fetch(modelUrl(model, host), { signal, redirect: "follow" }).catch((error: unknown) => {
      throw signal?.aborted ? error : new SpeechError("Kinemate can't reach the download. Check your internet connection, then try again.", { cause: error });
    });
    if (!response.ok || !response.body) throw new SpeechError(`The download server answered ${response.status}. Try again later.`);
    const hash = createHash("sha256");
    let done = 0;
    const count = new Transform({
      transform(chunk: Buffer, _, next) {
        hash.update(chunk);
        done += chunk.length;
        onProgress?.(done, model.size);
        next(null, chunk);
      },
    });
    // The web app checks types with the browser's streams: the same stream, under another name.
    await pipeline(Readable.fromWeb(response.body as unknown as NodeStream<Uint8Array>), count, createWriteStream(part), { signal });
    if (done !== model.size) throw new SpeechError(`The download stopped short: ${done} of ${model.size} bytes came. Try again.`);
    if (hash.digest("hex") !== model.sha256) throw new SpeechError("The downloaded file is not the one Kinemate expects, so it was deleted. Try again.");
    await rename(part, target);
  } finally {
    await rm(part, { force: true });
  }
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
