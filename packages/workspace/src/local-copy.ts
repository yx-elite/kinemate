import { randomUUID } from "node:crypto";
import { createWriteStream, type WriteStream } from "node:fs";
import { once } from "node:events";
import { mkdir, rename, rm } from "node:fs/promises";
import path from "node:path";
import { finished } from "node:stream/promises";
import { exists } from "./fs/exists.ts";
import { retryWhileBusy } from "./fs/retry-while-busy.ts";
import { localCacheFolder, localPaths } from "./paths.ts";

/** An unfinished local copy. Its name can't be a SHA-256, so it is never mistaken for a finished one. */
const UNFINISHED = ".copying-";

/**
 * A second copy of an import on this computer's own disk, written while the file streams in, so the
 * worker reads a local disk even when the workspace sits on a network drive. It costs no extra
 * wait. A failure here never fails the import: the worker then reads the workspace's copy.
 */
export class LocalCopy {
  private readonly temp = path.join(localCacheFolder(), `${UNFINISHED}${randomUUID()}`);
  private stream?: WriteStream;
  private failed = false;

  async write(chunk: Uint8Array): Promise<void> {
    if (this.failed) return;
    try {
      if (!this.stream) {
        await mkdir(localCacheFolder(), { recursive: true });
        this.stream = createWriteStream(this.temp);
        // A full disk shows up here, or in the next write.
        this.stream.on("error", (error) => {
          if (!this.failed) void this.fail(error);
        });
      }
      if (!this.stream.write(chunk)) await once(this.stream, "drain");
    } catch (error) {
      await this.fail(error);
    }
  }

  /** Moves the copy to `localPaths(sha256).step`. When that file is already there, it is the same file. */
  async finish(sha256: string): Promise<void> {
    if (this.failed || !this.stream) return;
    try {
      this.stream.end();
      await finished(this.stream);
      const target = localPaths(sha256);
      await mkdir(target.folder, { recursive: true });
      if (await exists(target.step)) await rm(this.temp, { force: true });
      else await retryWhileBusy(() => rename(this.temp, target.step));
    } catch (error) {
      await this.fail(error);
    }
  }

  /** Deletes the copy, such as when the import failed. */
  async discard(): Promise<void> {
    this.failed = true;
    const { stream } = this;
    if (stream && !stream.closed) {
      // A file that still opens shows up only once it opened, so it is deleted after it closed.
      const closed = new Promise((resolve) => stream.once("close", resolve));
      stream.destroy();
      await closed;
    }
    await rm(this.temp, { force: true });
  }

  private async fail(error: unknown): Promise<void> {
    if (this.failed) return;
    console.error("Kinemate couldn't keep a local copy of the import. The worker will read the workspace's copy.", error);
    await this.discard();
  }
}
