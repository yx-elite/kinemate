import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, rename, rm } from "node:fs/promises";
import path from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as NodeStream } from "node:stream/web";
import { type Said, say } from "@kinemate/words";
import { KinemateError } from "./errors.ts";
import { retryWhileBusy } from "./fs/retry-while-busy.ts";
import { ownPart } from "./own-folders.ts";

/** A file could not be downloaded, or what came is not the file it should be. */
export class DownloadError extends KinemateError {
  constructor(said: Said, options?: ErrorOptions) {
    super("DOWNLOAD", said, options);
  }
}

export type Download = {
  url: string;
  size: number;
  sha256: string;
};

type DownloadOptions = {
  /** Hears how many bytes came so far. */
  onProgress?: (done: number) => void;
  signal?: AbortSignal;
};

/** Whether there is a file at `file` with this SHA-256. */
async function isFile(file: string, sha256: string): Promise<boolean> {
  const hash = createHash("sha256");
  try {
    for await (const chunk of createReadStream(file)) hash.update(chunk as Buffer);
  } catch {
    return false;
  }
  return hash.digest("hex") === sha256;
}

/**
 * Downloads a file to a `.part` of its own beside `target` (`ownPart`), checks its size and SHA-256 as it comes in, and
 * only then names it `target`, once the disk has kept it. So a file there is always whole, also after a power cut: a failed or cancelled download deletes its `.part`, and
 * the old file, if any, stays as it was. One the app was closed in the middle of leaves its `.part` behind, for
 * `removeLeftoverParts`. Two copies of Kinemate can download the same file at once: the later one takes the place of the first.
 */
export async function downloadFile({ url, size, sha256 }: Download, target: string, { onProgress, signal }: DownloadOptions = {}): Promise<void> {
  const part = await ownPart(target);
  await mkdir(path.dirname(target), { recursive: true });
  try {
    const response = await fetch(url, { signal, redirect: "follow" }).catch((error: unknown) => {
      throw signal?.aborted ? error : new DownloadError(say("errors.download.cannotReach"), { cause: error });
    });
    if (!response.ok || !response.body) throw new DownloadError(say("errors.download.serverAnswered", { status: String(response.status) }));
    const wrongFile = () => new DownloadError(say("errors.download.wrongFile"));
    const hash = createHash("sha256");
    let done = 0;
    const watch = new Transform({
      transform(chunk: Buffer, _, next) {
        done += chunk.length;
        if (done > size) return next(wrongFile());
        hash.update(chunk);
        onProgress?.(done);
        next(null, chunk);
      },
    });
    // The web app checks types with the browser's streams: the same stream, under another name.
    await pipeline(Readable.fromWeb(response.body as unknown as NodeStream<Uint8Array>), watch, createWriteStream(part, { flush: true }), { signal });
    if (done !== size) throw new DownloadError(say("errors.download.stoppedShort", { done, size }));
    if (hash.digest("hex") !== sha256) throw wrongFile();
    await retryWhileBusy(() => rename(part, target)).catch(async (error: unknown) => {
      // Windows never replaces a file in use, such as a model another copy of Kinemate downloaded first and has loaded. It is just as good.
      if (!(await isFile(target, sha256))) throw error;
    });
  } finally {
    await rm(part, { force: true });
  }
}
