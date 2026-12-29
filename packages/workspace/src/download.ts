import { createHash } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, rename, rm } from "node:fs/promises";
import path from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as NodeStream } from "node:stream/web";
import { createGunzip } from "node:zlib";
import { type Said, say } from "@kinemate/words";
import { KinemateError } from "./errors.ts";

/** A file could not be downloaded, or what came is not the file it should be. */
export class DownloadError extends KinemateError {
  constructor(said: Said, options?: ErrorOptions) {
    super("DOWNLOAD", said, options);
  }
}

/** A download on its way ends in this. */
export const PART = ".part";

export type Download = {
  url: string;
  /** How big the file is and its SHA-256, as it comes over the wire. */
  size: number;
  sha256: string;
  /** Set when it comes packed with gzip: how big it is once unpacked, as it is saved. */
  unpacked?: number;
};

type DownloadOptions = {
  /** Hears how many bytes came so far. */
  onProgress?: (done: number) => void;
  signal?: AbortSignal;
};

/** Lets bytes through, tells how many came so far, and fails with `over` once there are more than `most`. */
const counted = (most: number, over: () => Error, onBytes: (chunk: Buffer, done: number) => void) => {
  let done = 0;
  return new Transform({
    transform(chunk: Buffer, _, next) {
      done += chunk.length;
      if (done > most) return next(over());
      onBytes(chunk, done);
      next(null, chunk);
    },
  });
};

/**
 * Downloads a file to `<target>.part`, checks its size and SHA-256 as it comes in, and only then names it
 * `target`. So a file there is always whole: a failed or cancelled download deletes its `.part`, and the old
 * file, if any, stays as it was. One the app was closed in the middle of leaves its `.part` behind.
 */
export async function downloadFile({ url, size, sha256, unpacked }: Download, target: string, { onProgress, signal }: DownloadOptions = {}): Promise<void> {
  const part = `${target}${PART}`;
  await mkdir(path.dirname(target), { recursive: true });
  try {
    const response = await fetch(url, { signal, redirect: "follow" }).catch((error: unknown) => {
      throw signal?.aborted ? error : new DownloadError(say("errors.download.cannotReach"), { cause: error });
    });
    if (!response.ok || !response.body) throw new DownloadError(say("errors.download.serverAnswered", { status: String(response.status) }));
    const wrongFile = () => new DownloadError(say("errors.download.wrongFile"));
    const hash = createHash("sha256");
    let came = 0;
    let saved = 0;
    const incoming = counted(size, wrongFile, (chunk, done) => {
      hash.update(chunk);
      came = done;
      onProgress?.(done);
    });
    // The web app checks types with the browser's streams: the same stream, under another name.
    const body = Readable.fromWeb(response.body as unknown as NodeStream<Uint8Array>);
    const file = createWriteStream(part);
    if (unpacked === undefined) await pipeline(body, incoming, file, { signal });
    else {
      await pipeline(body, incoming, createGunzip(), counted(unpacked, wrongFile, (_, done) => (saved = done)), file, { signal }).catch((error: NodeJS.ErrnoException) => {
        // A pack that stops halfway or isn't one at all fails in the unpacker, with words nobody can use.
        if (!error.code?.startsWith("Z_")) throw error;
        throw came < size ? stoppedShort(came, size) : wrongFile();
      });
    }
    if (came !== size) throw stoppedShort(came, size);
    if (hash.digest("hex") !== sha256 || (unpacked !== undefined && saved !== unpacked)) throw wrongFile();
    await rename(part, target);
  } finally {
    await rm(part, { force: true });
  }
}

const stoppedShort = (done: number, size: number) => new DownloadError(say("errors.download.stoppedShort", { done, size }));
