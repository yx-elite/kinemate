import { rm } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";
import { type BrokenLock, LockFile } from "@kinemate/schema";
import type { z } from "zod";
import { InvalidFileError, LockLostError, NewerFormatError, NewerModuleError, WorkspaceAwayError } from "../errors.ts";
import { exists } from "../fs/exists.ts";
import { readFolder } from "../fs/read-folder.ts";
import { assertNotNewer, type FileSchema, readJson } from "../fs/read-json.ts";
import { writeJsonSafely, writeTextSafely } from "../fs/write-json-safely.ts";
import { retryWhileBusy } from "../fs/retry-while-busy.ts";
import { newerIn } from "../newer.ts";
import { modulePaths, workspacePaths } from "../paths.ts";

/** How often the builder beats, and how long a heartbeat must stand still before others may take over. */
export type LockTiming = { beatEvery: number; staleAfter: number };
export const LOCK_TIMING: LockTiming = { beatEvery: 10_000, staleAfter: 120_000 };

/** A lock you hold. Only `takeLock` and `takeOver` make one. */
export type HeldLock = { readonly root: string; readonly moduleId: string; readonly lock: LockFile };

const HALF_WRITTEN_TRIES = 5;
export const BROKEN_LOCK: BrokenLock = { token: "broken" };

/** The lock you hold, in a workspace whose folder is now at `root`: the lock moved with it. */
export const movedLock = (held: HeldLock, root: string): HeldLock => ({ ...held, root });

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

/** The token in lock.json, or undefined when nobody holds the lock. A lock only a newer Kinemate can read is held by someone else, so its token is null. */
export async function tokenIn(file: string): Promise<string | null | undefined> {
  try {
    return (await readLock(file))?.token;
  } catch (error) {
    if (error instanceof NewerFormatError) return null;
    throw error;
  }
}

/** The numbers of the claims made to end the lock with `token`. */
export async function claimsOn(paths: ReturnType<typeof modulePaths>, token: string): Promise<number[]> {
  const entries = await readFolder(paths.lockBeats);
  return entries.flatMap((entry) => paths.lockEndingClaim(token, entry.name) ?? []);
}

/**
 * How a lock you hold stands now:
 *
 * - `mine`: lock.json still holds your token. Go on.
 * - `lost`: someone took over, the lock ended, or the module was deleted. Your turn is over for good, as a token never comes back.
 *   A lock of a shape only a newer Kinemate knows is someone else's too: yours is of this one's.
 * - `away`: nothing of the workspace can be found, such as while its network drive drops. Nobody can say
 *   who builds, so save nothing, forget nothing, and ask again. Once it is back, lock.json tells whether someone took over meanwhile.
 *
 * A workspace that was moved, renamed or deleted looks the same as one that is away. Fails when the disk gives an error, which says no more than `away`.
 */
export async function lockStanding(held: HeldLock): Promise<"mine" | "lost" | "away"> {
  const { lock } = modulePaths(held.root, held.moduleId);
  let found = await tokenIn(lock);
  if (found === undefined) {
    // A drive that is away hides lock.json too. The modules folder stays when a lock ends or a module is deleted.
    if (!(await exists(workspacePaths(held.root).modules))) return "away";
    // The drive may have come back between the two looks.
    found = await tokenIn(lock);
  }
  return found === held.lock.token ? "mine" : "lost";
}

/**
 * Call before every write into the module. Throws `LockLostError` when someone took over, and `WorkspaceAwayError` while the workspace can't be found.
 * Throws `NewerModuleError` when a newer Kinemate's file came into the module, also while you hold its lock: a sync program and a copy by hand
 * ask no lock. Nobody can tell then what fits that file, so nothing at all is saved beside it.
 */
export async function assertStillMine(held: HeldLock): Promise<void> {
  const [standing, newer] = await Promise.all([lockStanding(held), newerIn(held.root, held.moduleId)]);
  if (standing === "away") throw new WorkspaceAwayError();
  if (newer) throw new NewerModuleError({ meanwhile: true });
  if (standing === "lost") throw new LockLostError();
}

/** Removes the module's file `target`, if it is there, for its builder. Fails with `LockLostError` when someone took over, and with `NewerFormatError` when a newer Kinemate saved it, and then it stays. */
export async function removeAsBuilder(held: HeldLock, target: string, schema: FileSchema): Promise<void> {
  await assertNotNewer(target, schema);
  await retryWhileBusy(async () => {
    await assertStillMine(held);
    await rm(target, { force: true });
  });
}

/**
 * Writes `data` over the module's file `target`, for its builder. The lock is checked before anything
 * is made, so a deleted module never comes back as an empty folder. It is checked again once the new
 * file is written, right before it takes the old one's place: a builder whose computer stalled past
 * a takeover finds out then, and never saves over the new builder's file. Fails as `assertStillMine`
 * does, and then nothing changes. Only the moment of the rename itself is left open.
 */
export async function writeAsBuilder<S extends FileSchema>(held: HeldLock, target: string, schema: S, data: z.infer<S>, options: { compact?: boolean } = {}): Promise<void> {
  await assertStillMine(held);
  await writeJsonSafely(target, schema, data, { ...options, beforeRename: () => assertStillMine(held) });
}

/**
 * Like `writeAsBuilder`, for `text` the caller has already checked against its shape: nothing is
 * parsed again here. Checks the lock before writing and again right before the rename.
 */
export async function writeTextAsBuilder(held: HeldLock, target: string, schema: FileSchema, text: string): Promise<void> {
  await assertStillMine(held);
  await assertNotNewer(target, schema);
  await writeTextSafely(target, text, { beforeRename: () => assertStillMine(held) });
}
