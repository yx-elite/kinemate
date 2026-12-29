import { createWriteStream } from "node:fs";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { SamplePath } from "@kinemate/schema";
import { say } from "@kinemate/words";
import { DownloadError } from "@kinemate/workspace";
import { openPromise } from "yauzl";

/**
 * Unpacks the zip file `from` into the folder `into`, `most` bytes at most. A file that would land outside the folder, or
 * has a name that doesn't work on macOS and Windows, stops it: the zip is not one of ours. What came before stays there.
 */
export async function unzip(from: string, into: string, most: number, signal?: AbortSignal): Promise<void> {
  const wrongFile = () => new DownloadError(say("errors.download.wrongFile"));
  // Its own errors have words nobody can use, and no code, or a code of zlib's. One of the disk, such as a full one, has another code.
  const failed = (error: unknown) => {
    const code = String((error as NodeJS.ErrnoException).code ?? "");
    return error instanceof DownloadError || (code && !code.startsWith("Z_")) ? error : wrongFile();
  };
  const zip = await openPromise(from, { autoClose: false }).catch((error: unknown) => Promise.reject(failed(error)));
  try {
    let bytes = 0;
    // A Mac and Windows take "A.step" and "a.step" for one file.
    const names = new Set<string>();
    for await (const entry of zip.eachEntry()) {
      if (entry.fileName.endsWith("/")) continue;
      bytes += entry.uncompressedSize;
      const name = entry.fileName.toLowerCase();
      if (bytes > most || names.has(name) || !SamplePath.safeParse(entry.fileName).success) throw wrongFile();
      names.add(name);
      const target = path.join(into, ...entry.fileName.split("/"));
      await mkdir(path.dirname(target), { recursive: true });
      // It checks that no more bytes come than the entry says.
      await pipeline(await zip.openReadStreamPromise(entry), createWriteStream(target, { flags: "wx" }), { signal });
    }
    signal?.throwIfAborted();
  } catch (error) {
    throw failed(error);
  } finally {
    zip.close();
  }
}
