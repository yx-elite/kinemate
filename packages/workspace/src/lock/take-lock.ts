import { randomUUID } from "node:crypto";
import { rm, unlink } from "node:fs/promises";
import { type LeftLock, LockFile, type Person } from "@kinemate/schema";
import { LockHeldError } from "../errors.ts";
import { createNewFile, makeModuleFolder } from "../fs/create-new.ts";
import { retryWhileBusy } from "../fs/retry-while-busy.ts";
import { jsonText, writeJsonSafely } from "../fs/write-json-safely.ts";
import { assertKnown } from "../newer.ts";
import { type ModulePaths, modulePaths } from "../paths.ts";
import { currentPerson } from "../person.ts";
import { BROKEN_LOCK, claimsOn, type HeldLock, readLock, tokenIn } from "./lock.ts";

/**
 * Makes `you` the builder of a module. Fails with `LockHeldError`, which names the builder, while
 * someone holds it, and with `NewerModuleError` when a newer Kinemate saved the module.
 */
export async function takeLock(root: string, moduleId: string, you = currentPerson()): Promise<HeldLock> {
  await assertKnown(root, moduleId);
  const paths = modulePaths(root, moduleId);
  await makeBeatsFolder(paths);
  const lock = newLock(you, null);
  const text = jsonText(paths.lock, LockFile, lock);
  // Goes round again only when the builder let go between our try and our read.
  for (;;) {
    if (await createNewFile(paths.lock, text)) return stillKnown({ root, moduleId, lock });
    const holder = await readLock(paths.lock);
    if (holder) throw new LockHeldError(holder);
  }
}

/**
 * Takes over a lock its builder left, and records whose it was. Fails with `LockHeldError` when
 * someone else got there first, and as `takeLock` does. If the lock is free by then, it simply takes it.
 */
export async function takeOver(root: string, moduleId: string, left: LeftLock, you = currentPerson()): Promise<HeldLock> {
  await assertKnown(root, moduleId);
  const paths = modulePaths(root, moduleId);
  await makeBeatsFolder(paths);
  const lock = newLock(you, left.kind === "unknown-stale" ? null : left.lock.builder);
  // One rename swaps the left lock for ours, so the module never looks free in between.
  if (await endLock(paths, left.lock.token, left.claim, () => writeJsonSafely(paths.lock, LockFile, lock))) return stillKnown({ root, moduleId, lock });
  return takeLock(root, moduleId, you);
}

/** The lock, once a second look finds nothing of a newer Kinemate: one may have built and stopped between the first look and this lock. Nobody else writes from here on. */
async function stillKnown(held: HeldLock): Promise<HeldLock> {
  try {
    await assertKnown(held.root, held.moduleId);
    return held;
  } catch (error) {
    await releaseLock(held);
    throw error;
  }
}

/**
 * Stops building. Does nothing when someone took over already, or has claimed the lock to take it
 * over: then the lock goes stale like any quiet lock. Stop the heartbeat first.
 */
export async function releaseLock(held: HeldLock): Promise<void> {
  const paths = modulePaths(held.root, held.moduleId);
  await endLock(paths, held.lock.token, 0, () => retryWhileBusy(() => unlink(paths.lock)));
}

function newLock(builder: Person, takenOverFrom: Person | null): LockFile {
  return { format: 1, token: randomUUID(), builder, since: new Date().toISOString(), takenOverFrom };
}

/**
 * Makes claim `claim` on the lock with `token`, then runs `end` to replace or remove that lock, if
 * lock.json still holds it. Returns false, having ended nothing, when that lock has ended already or
 * someone else made that claim.
 *
 * Why `end` never hits a newer lock: only one caller can make each claim file,
 * `<token>.ending.<claim>`, and it reads lock.json after making it. If lock.json still holds `token`
 * then, it keeps it until `end` runs: nobody can make a fresh lock, because takeLock only makes a
 * lock.json that is missing, and nobody else can end it without a claim of their own. A watcher
 * allows the next claim only once the last one has stood still for the whole stale limit, the same
 * rule as for heartbeats: a program that stops that long is gone. Taking back your own stopped lock
 * makes claim 0, so it goes ahead only while nobody has claimed that lock yet. Claims on a lock still in
 * lock.json are never removed, so no claim is made twice, and a release, which makes claim 0, never
 * ends a lock that someone has claimed. A late caller, whose lock already ended, reads another token
 * or none and stops. Every broken lock.json has the token "broken", so a later one can look like one
 * that ended. Its claims are never removed either, so a late caller finds its claim already made.
 */
async function endLock(paths: ModulePaths, token: string, claim: number, end: () => Promise<void>): Promise<boolean> {
  if (!(await createNewFile(paths.lockEnding(token, claim), ""))) return false;
  // If this throws, the claim stays, as if this program had died: the lock goes stale and is taken over.
  const ended = (await tokenIn(paths.lock)) === token;
  if (ended) await end();
  // A real token never comes back, so once its lock is gone, its claims and heartbeat are rubbish.
  if (token !== BROKEN_LOCK.token) await removeLeftovers(paths, token);
  return ended;
}

/** lock-beats/ exists before any lock.json, so every lock has a place for its heartbeat and its ending. */
const makeBeatsFolder = (paths: ModulePaths) => retryWhileBusy(() => makeModuleFolder(paths.lockBeats));

/** Leftover files here are harmless, so failing to delete them never fails the caller. */
async function removeLeftovers(paths: ModulePaths, token: string): Promise<void> {
  const claims = await claimsOn(paths, token).catch(() => []);
  const files = [paths.lockBeat(token), ...claims.map((claim) => paths.lockEnding(token, claim))];
  await Promise.all(files.map((file) => retryWhileBusy(() => rm(file, { force: true })).catch(() => undefined)));
}
