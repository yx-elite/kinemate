import { createHash, randomUUID } from "node:crypto";
import { createReadStream, createWriteStream, type WriteStream } from "node:fs";
import { once } from "node:events";
import { mkdir, rename, rm } from "node:fs/promises";
import path from "node:path";
import { finished, pipeline } from "node:stream/promises";
import { StepChangedError } from "./errors.ts";
import { exists } from "./fs/exists.ts";
import { retryWhileBusy } from "./fs/retry-while-busy.ts";
import { localCacheFolder, localPaths } from "./paths.ts";

/** An unfinished local copy. Its name can't be a SHA-256, so it is never mistaken for a finished one. */
const UNFINISHED = ".copying-";
const unfinished = () => path.join(localCacheFolder(), `${UNFINISHED}${randomUUID()}`);

/**
 * A second copy of an import on this computer's own disk, written while the file streams in, so the
 * worker reads a local disk even when the workspace sits on a network drive. It costs no extra
 * wait. A failure here never fails the import: the first job copies the file in again (`localStep`).
 */
export class LocalCopy {
  private readonly temp = unfinished();
  private stream?: WriteStream;
  private failed = false;

  async write(chunk: Uint8Array): Promise<void> {
    if (this.failed) return;
    try {
      if (!this.stream) {
        await mkdir(localCacheFolder(), { recursive: true });
        this.stream = createWriteStream(this.temp, { flush: true });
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

  /** Moves the copy to `localPaths(sha256).step`. */
  async finish(sha256: string): Promise<void> {
    if (this.failed || !this.stream) return;
    try {
      this.stream.end();
      await finished(this.stream);
      await moveIntoPlace(this.temp, sha256);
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
    console.error("Kinemate couldn't keep a local copy of the import. The first job will copy it from the workspace.", error);
    await this.discard();
  }
}

/**
 * This computer's copy of a revision's STEP file, which the worker reads. When there is none, such
 * as for a file a teammate imported, `workspaceStep` is copied in first and kept only when its
 * SHA-256 is `sha256`. So the worker never reads the workspace, where teammates can change files,
 * and what it saves under that SHA-256 on this computer is always made from that file.
 *
 * Fails with `StepChangedError` when the workspace's copy is gone or isn't that file.
 */
export async function localStep(workspaceStep: string, sha256: string, signal?: AbortSignal): Promise<string> {
  const target = localPaths(sha256).step;
  if (await exists(target)) return target;
  if (!(await exists(workspaceStep))) throw new StepChangedError();
  await mkdir(localCacheFolder(), { recursive: true });
  const temp = unfinished();
  try {
    const hash = createHash("sha256");
    const hashed = async function* (source: AsyncIterable<Buffer>) {
      for await (const chunk of source) {
        hash.update(chunk);
        yield chunk;
      }
    };
    await pipeline(createReadStream(workspaceStep), hashed, createWriteStream(temp, { flush: true }), { signal });
    if (hash.digest("hex") !== sha256) throw new StepChangedError();
    await moveIntoPlace(temp, sha256);
  } finally {
    await rm(temp, { force: true });
  }
  return target;
}

/**
 * Moves a finished copy to `localPaths(sha256).step`. When that file is already there, it is the same
 * file, so it stays. Two jobs can copy the same file at once: on Windows the later rename then fails
 * while a worker reads the first copy, which is just as good.
 */
async function moveIntoPlace(temp: string, sha256: string): Promise<void> {
  const target = localPaths(sha256);
  await mkdir(target.folder, { recursive: true });
  try {
    if (!(await exists(target.step))) return await retryWhileBusy(() => rename(temp, target.step));
  } catch (error) {
    if (!(await exists(target.step))) throw error;
  }
  await rm(temp, { force: true });
}
