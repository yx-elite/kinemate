import { readdir } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";
import { type BrokenLock, LockFile } from "@kinemate/schema";
import { InvalidFileError, LockLostError } from "../errors.ts";
import { readJson } from "../fs/read-json.ts";
import { retryWhileBusy } from "../fs/retry-while-busy.ts";
import { modulePaths } from "../paths.ts";

/** How often the builder beats, and how long a heartbeat must stand still before others may take over. */
export type LockTiming = { beatEvery: number; staleAfter: number };
export const LOCK_TIMING: LockTiming = { beatEvery: 10_000, staleAfter: 120_000 };

/** A lock you hold. Only `takeLock` and `takeOver` make one. */
export type HeldLock = { readonly root: string; readonly moduleId: string; readonly lock: LockFile };

const HALF_WRITTEN_TRIES = 5;
export const BROKEN_LOCK: BrokenLock = { token: "broken" };

/** The lock in lock.json, `BROKEN_LOCK` when lock.json stays unreadable, or undefined when nobody holds it. */
export async function readLock(file: string): Promise<LockFile | BrokenLock | undefined> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await retryWhileBusy(() => readJson(file, LockFile));
    } catch (error) {
      if (!(error instanceof InvalidFileError)) throw error;
      // takeLock makes lock.json first and fills it a moment later, so it can read as empty for a
      // moment. Unreadable for longer, someone holds it who crashed before filling it, or broke it.
      if (attempt >= HALF_WRITTEN_TRIES) return BROKEN_LOCK;
      await sleep(20 * attempt);
    }
  }
}

/** The numbers of the claims made to end the lock with `token`. */
export async function claimsOn(paths: ReturnType<typeof modulePaths>, token: string): Promise<number[]> {
  const names = await retryWhileBusy(() => readdir(paths.lockBeats)).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
  return names.flatMap((name) => paths.lockEndingClaim(token, name) ?? []);
}

export async function isStillMine(held: HeldLock): Promise<boolean> {
  return (await readLock(modulePaths(held.root, held.moduleId).lock))?.token === held.lock.token;
}

/** Call before every write into the module. Throws `LockLostError` when someone took over. */
export async function assertStillMine(held: HeldLock): Promise<void> {
  if (!(await isStillMine(held))) throw new LockLostError();
}
