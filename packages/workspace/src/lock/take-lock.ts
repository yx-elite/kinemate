import { randomUUID } from "node:crypto";
import { mkdir, rm, unlink } from "node:fs/promises";
import { LockFile, type LockState, type Person } from "@kinemate/schema";
import { LockHeldError, ModuleNotFoundError } from "../errors.ts";
import { createNewFile } from "../fs/create-new.ts";
import { retryWhileBusy } from "../fs/retry-while-busy.ts";
import { jsonText, writeJsonSafely } from "../fs/write-json-safely.ts";
import { modulePaths } from "../paths.ts";
import { currentPerson } from "../person.ts";
import { type HeldLock, readLock } from "./lock.ts";

type ModulePaths = ReturnType<typeof modulePaths>;

/** Makes you the builder of a module. Fails with `LockHeldError`, which names the builder, while someone holds it. */
export async function takeLock(root: string, moduleId: string): Promise<HeldLock> {
  const paths = modulePaths(root, moduleId);
  await makeBeatsFolder(paths);
  const lock = newLock(null);
  const text = jsonText(paths.lock, LockFile, lock);
  // Goes round again only when the builder let go between our try and our read.
  for (;;) {
    if (await createNewFile(paths.lock, text)) return { root, moduleId, lock };
    const holder = await readLock(paths.lock);
    if (holder) throw new LockHeldError(holder);
  }
}

/**
 * Takes over a lock whose heartbeat went stale, and records whose it was. Fails with `LockHeldError`
 * when someone else got there first. If the lock is free by then, it simply takes it.
 */
export async function takeOver(root: string, moduleId: string, stale: Extract<LockState, { kind: "theirs-stale" }>): Promise<HeldLock> {
  const paths = modulePaths(root, moduleId);
  const lock = newLock(stale.lock.builder);
  // One rename swaps the stale lock for ours, so the module never looks free in between.
  if (await endLock(paths, stale.lock.token, () => writeJsonSafely(paths.lock, LockFile, lock))) return { root, moduleId, lock };
  return takeLock(root, moduleId);
}

/** Stops building. Does nothing when someone took over already. Stop the heartbeat first. */
export async function releaseLock(held: HeldLock): Promise<void> {
  const paths = modulePaths(held.root, held.moduleId);
  await endLock(paths, held.lock.token, () => retryWhileBusy(() => unlink(paths.lock)));
}

function newLock(takenOverFrom: Person | null): LockFile {
  return { format: 1, token: randomUUID(), builder: currentPerson(), since: new Date().toISOString(), takenOverFrom };
}

/**
 * Runs `end` to replace or remove the lock with `token`, if lock.json still holds it. Returns false,
 * having changed nothing, when that lock has ended already or someone else is ending it.
 *
 * Why `end` never hits a newer lock: only the one caller that makes `<token>.ending` may end that
 * lock, and it reads lock.json after making it. If lock.json still holds `token` then, it keeps it
 * until `end` runs: nobody else can end it without that file, and nobody can make a fresh lock,
 * because takeLock only makes a lock.json that is missing. A late caller, whose lock already ended,
 * reads another token or none and stops. So the `.ending` file can go as soon as `end` is done.
 */
async function endLock(paths: ModulePaths, token: string, end: () => Promise<void>): Promise<boolean> {
  const ending = paths.lockEnding(token);
  if (!(await createNewFile(ending, ""))) return false;
  try {
    if ((await readLock(paths.lock))?.token !== token) return false;
    await end();
  } finally {
    await removeQuietly(ending);
  }
  await removeQuietly(paths.lockBeat(token));
  return true;
}

/** lock-beats/ exists before any lock.json, so every lock has a place for its heartbeat and its ending. */
async function makeBeatsFolder(paths: ModulePaths): Promise<void> {
  try {
    // Not recursive: never make folders for a module that is gone.
    await mkdir(paths.lockBeats);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT") throw new ModuleNotFoundError();
    if (code !== "EEXIST") throw error;
  }
}

/** A leftover file here is harmless, so failing to delete it never fails the caller. */
async function removeQuietly(file: string): Promise<void> {
  await retryWhileBusy(() => rm(file, { force: true })).catch(() => undefined);
}
