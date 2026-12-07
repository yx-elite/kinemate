import { stat } from "node:fs/promises";
import { type BrokenLock, HeartbeatFile, type LockFile, type LockState } from "@kinemate/schema";
import { readJson } from "../fs/read-json.ts";
import { retryWhileBusy } from "../fs/retry-while-busy.ts";
import { modulePaths } from "../paths.ts";
import { claimsOn, type HeldLock, LOCK_TIMING, type LockTiming, readLock } from "./lock.ts";

export type LockWatch = {
  /** Reads the lock and says what state it is in for you. `mine` is the lock you hold, if any. */
  check(mine?: HeldLock): Promise<LockState>;
};

/**
 * What a watcher remembers about someone else's lock: which one it is, its heartbeat and its last
 * claim, and since when neither has changed, on the watcher's own clock. `moved` is true when the last
 * change was a beat, or when the watcher first saw the lock: a lock it has just found counts as alive.
 */
type Seen = { id: string; beat: number | undefined; claim: number | undefined; quietSince: number; moved: boolean };

/**
 * Watches one module's lock. Someone else's lock is judged only by whether its heartbeat or its
 * claims change between checks, timed on this computer's clock, so a wrong clock on their computer
 * never matters. Keep one watch per module and check it again and again: it remembers what it saw.
 */
export function watchLock(
  root: string,
  moduleId: string,
  { clock = Date.now, timing = LOCK_TIMING }: { clock?: () => number; timing?: LockTiming } = {},
): LockWatch {
  const paths = modulePaths(root, moduleId);
  let seen: Seen | undefined;
  return {
    async check(mine) {
      const lock = await readLock(paths.lock);
      if (!lock || (mine && lock.token === mine.lock.token)) {
        seen = undefined;
        return mine && lock ? { kind: "mine", lock: mine.lock } : { kind: "free" };
      }
      const [beat, claims, id] = await Promise.all([
        retryWhileBusy(() => readJson(paths.lockBeat(lock.token), HeartbeatFile)),
        claimsOn(paths, lock.token),
        lockId(paths.lock, lock),
      ]);
      const now = clock();
      seen = observe(seen, id, beat?.beat, claims.length ? Math.max(...claims) : undefined, now);
      return judge(lock, seen, now, timing);
    },
  };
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
  if (seen?.id !== id) return { id, beat, claim, quietSince: now, moved: true };
  if (seen.beat === beat && seen.claim === claim) return seen;
  // A new claim means someone is ending the lock, not that its builder is alive.
  return { id, beat, claim, quietSince: now, moved: seen.beat !== beat };
}

function judge(lock: LockFile | BrokenLock, { claim, quietSince, moved }: Seen, now: number, { beatEvery, staleAfter }: LockTiming): LockState {
  const quiet = now - quietSince;
  const stale = quiet >= staleAfter;
  // The taker makes the claim after the last one, which stood still as long as a dead heartbeat.
  const next = claim === undefined ? 0 : claim + 1;
  const staleAt = quietSince + staleAfter;
  if (!("builder" in lock)) return stale ? { kind: "unknown-stale", lock, claim: next } : { kind: "unknown-checking", lock, staleAt };
  if (stale) return { kind: "theirs-stale", lock, claim: next };
  // One late beat, such as on a slow network drive, doesn't count as stopped.
  if (moved && quiet < 2 * beatEvery) return { kind: "theirs-alive", lock };
  return { kind: "theirs-checking", lock, staleAt };
}
