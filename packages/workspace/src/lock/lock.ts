import { rm } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";
import { type BrokenLock, LockFile } from "@kinemate/schema";
import type { z } from "zod";
import { InvalidFileError, LockLostError } from "../errors.ts";
import { readFolder } from "../fs/read-folder.ts";
import { type FileSchema, readJson } from "../fs/read-json.ts";
import { writeJsonSafely } from "../fs/write-json-safely.ts";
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
  const entries = await readFolder(paths.lockBeats);
  return entries.flatMap((entry) => paths.lockEndingClaim(token, entry.name) ?? []);
}

export async function isStillMine(held: HeldLock): Promise<boolean> {
  return (await readLock(modulePaths(held.root, held.moduleId).lock))?.token === held.lock.token;
}

/** Call before every write into the module. Throws `LockLostError` when someone took over. */
export async function assertStillMine(held: HeldLock): Promise<void> {
  if (!(await isStillMine(held))) throw new LockLostError();
}

/** Removes the module's file `target`, if it is there, for its builder. Fails with `LockLostError` when someone took over, and then it stays. */
export async function removeAsBuilder(held: HeldLock, target: string): Promise<void> {
  await retryWhileBusy(async () => {
    await assertStillMine(held);
    await rm(target, { force: true });
  });
}

/**
 * Writes `data` over the module's file `target`, for its builder. The lock is checked before anything
 * is made, so a deleted module never comes back as an empty folder. It is checked again once the new
 * file is written, right before it takes the old one's place: a builder whose computer stalled past
 * a takeover finds out then, and never saves over the new builder's file. Fails with
 * `LockLostError`, and then nothing changes. Only the moment of the rename itself is left open.
 */
export async function writeAsBuilder<S extends FileSchema>(held: HeldLock, target: string, schema: S, data: z.infer<S>, options: { compact?: boolean } = {}): Promise<void> {
  await assertStillMine(held);
  await writeJsonSafely(target, schema, data, { ...options, beforeRename: () => assertStillMine(held) });
}
