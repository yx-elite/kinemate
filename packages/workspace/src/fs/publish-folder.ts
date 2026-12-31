import { randomUUID } from "node:crypto";
import { cp, mkdir, rename } from "node:fs/promises";
import path from "node:path";
import { exists } from "./exists.ts";
import { removeScratch } from "./remove-scratch.ts";
import { retryWhileBusy } from "./retry-while-busy.ts";

/** A folder on its way into place starts with this. One that a crash left is safe to delete. */
export const PUBLISHING_PREFIX = ".publishing-";

/**
 * Moves the finished folder `source` to `target` in one rename, only if nothing is there yet. So a
 * reader sees all of `target` or none of it. `source` may sit on another disk, such as a job's
 * folder on this computer, and a rename can't cross disks. So it is first copied into a
 * `.publishing-<id>` folder beside `target`. When two jobs finish at once, exactly one wins: the
 * other gets false. `source` and the copy are deleted either way. `beforeRename` runs once the copy is
 * whole, which takes a while for a big one: if it throws, nothing changes.
 */
export async function publishFolder(source: string, target: string, beforeRename?: () => Promise<void>): Promise<boolean> {
  const staging = path.join(path.dirname(target), `${PUBLISHING_PREFIX}${randomUUID()}`);
  try {
    if (await exists(target)) return false;
    await mkdir(path.dirname(target), { recursive: true });
    await cp(source, staging, { recursive: true });
    await beforeRename?.();
    // A folder can't be renamed onto a full one: that fails on macOS, Linux and Windows alike.
    await retryWhileBusy(() => rename(staging, target));
    return true;
  } catch (error) {
    if (await exists(target)) return false;
    throw error;
  } finally {
    await Promise.all([staging, source].map(removeScratch));
  }
}
