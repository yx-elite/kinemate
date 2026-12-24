import { stat } from "node:fs/promises";
import { type BrokenLock, HeartbeatFile, type LockFile, type LockState, type Person } from "@kinemate/schema";
import { InvalidFileError, WorkspaceAwayError } from "../errors.ts";
import { readJson } from "../fs/read-json.ts";
import { retryWhileBusy } from "../fs/retry-while-busy.ts";
import { modulePaths } from "../paths.ts";
import { currentPerson, isSamePerson } from "../person.ts";
import { claimsOn, type HeldLock, LOCK_TIMING, lockStanding, type LockTiming, readLock } from "./lock.ts";

export type LockWatch = {
  /** Reads the lock and says what state it is in for you. `mine` is the lock you hold, if any: then it fails with `WorkspaceAwayError` while the workspace can't be found. */
  check(mine?: HeldLock): Promise<LockState>;
};

/**
 * What a watcher remembers about a lock it doesn't hold: which one it is, its heartbeat and its last
 * claim, since when neither has changed, on the watcher's own clock, and what changed last.
 */
type Seen = { id: string; beat: number | undefined; claim: number | undefined; quietSince: number; change: "first-sight" | "beat" | "claim" };

/**
 * Watches one module's lock for `you`. Someone else's lock is judged only by whether its heartbeat or
 * its claims change between checks, timed on this computer's clock, so a wrong clock on their
 * computer never matters. Keep one watch per module and check it again and again: it remembers what
 * it saw.
 */
export function watchLock(
  root: string,
  moduleId: string,
  { clock = Date.now, timing = LOCK_TIMING, you = currentPerson() }: { clock?: () => number; timing?: LockTiming; you?: Person } = {},
): LockWatch {
  const paths = modulePaths(root, moduleId);
  let seen: Seen | undefined;
  return {
    async check(mine) {
      if (mine) {
        const standing = await lockStanding(mine);
        if (standing === "away") throw new WorkspaceAwayError();
        if (standing === "mine") {
          seen = undefined;
          return { kind: "mine", lock: mine.lock };
        }
      }
      const lock = await readLock(paths.lock);
      if (!lock) {
        seen = undefined;
        return { kind: "free" };
      }
      const [beat, claims, id] = await Promise.all([
        readBeat(paths.lockBeat(lock.token)),
        claimsOn(paths, lock.token),
        lockId(paths.lock, lock),
      ]);
      const now = clock();
      seen = observe(seen, id, beat, claims.length ? Math.max(...claims) : undefined, now);
      return judge(lock, seen, now, timing, you);
    },
  };
}

/**
 * The heartbeat's number. A heartbeat that is missing or damaged, such as after a power cut, counts as
 * none, so its lock goes stale like any quiet one. One of a newer Kinemate still fails: that builder may be alive.
 */
async function readBeat(file: string): Promise<number | undefined> {
  try {
    return (await retryWhileBusy(() => readJson(file, HeartbeatFile)))?.beat;
  } catch (error) {
    if (error instanceof InvalidFileError) return undefined;
    throw error;
  }
}

/**
 * Tells one lock from the next. Every broken lock.json has the token "broken", so a broken one is also
 * told apart by when its file last changed. That time is only compared, so a wrong clock never matters.
 */
async function lockId(file: string, lock: LockFile | BrokenLock): Promise<string> {
  if ("builder" in lock) return lock.token;
  // Unreadable, such as just removed: the token alone, as if no time were known.
  return stat(file).then((info) => `${lock.token}@${info.mtimeMs}`, () => lock.token);
}

function observe(seen: Seen | undefined, id: string, beat: number | undefined, claim: number | undefined, now: number): Seen {
  if (seen?.id !== id) return { id, beat, claim, quietSince: now, change: "first-sight" };
  if (seen.beat === beat && seen.claim === claim) return seen;
  // A new claim means someone is ending the lock, not that its builder is alive.
  return { id, beat, claim, quietSince: now, change: seen.beat !== beat ? "beat" : "claim" };
}

function judge(lock: LockFile | BrokenLock, { claim, quietSince, change }: Seen, now: number, { beatEvery, staleAfter }: LockTiming, you: Person): LockState {
  const quiet = now - quietSince;
  const stale = quiet >= staleAfter;
  // The taker makes the claim after the last one, which stood still as long as a dead heartbeat.
  const next = claim === undefined ? 0 : claim + 1;
  const staleAt = quietSince + staleAfter;
  if (!("builder" in lock)) return stale ? { kind: "unknown-stale", lock, claim: next } : { kind: "unknown-checking", lock, staleAt };
  // One late beat, such as on a slow network drive, doesn't count as stopped. A lock just found
  // counts as alive until it has had time to beat.
  const fresh = quiet < 2 * beatEvery;
  const alive = fresh && change !== "claim";
  // Your name, and nobody is ending it: a session of yours that stopped, since each computer runs one
  // Kinemate. Another Kinemate of yours that still runs shows by its beat, so wait one beat to be sure.
  if (isSamePerson(lock.builder, you) && claim === undefined) {
    if (change === "first-sight" && fresh) return { kind: "mine-checking", lock, staleAt: quietSince + 2 * beatEvery };
    if (!alive) return { kind: "mine-stopped", lock, claim: 0 };
  }
  if (stale) return { kind: "theirs-stale", lock, claim: next };
  if (alive) return { kind: "theirs-alive", lock };
  return { kind: "theirs-checking", lock, staleAt };
}
