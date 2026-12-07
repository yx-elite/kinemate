import { HeartbeatFile, type LockFile, type LockState } from "@kinemate/schema";
import { readJson } from "../fs/read-json.ts";
import { retryWhileBusy } from "../fs/retry-while-busy.ts";
import { modulePaths } from "../paths.ts";
import { type HeldLock, LOCK_TIMING, type LockTiming, readLock } from "./lock.ts";

export type LockWatch = {
  /** Reads the lock and says what state it is in for you. `mine` is the lock you hold, if any. */
  check(mine?: HeldLock): Promise<LockState>;
};

/** What a watcher remembers about someone else's lock. `quietSince` is on the watcher's own clock. */
type Seen = { token: string; beat: number | undefined; quietSince: number; moved: boolean };

/**
 * Watches one module's lock. Someone else's lock is judged only by whether its heartbeat changes
 * between checks, timed on this computer's clock, so a wrong clock on their computer never matters.
 * Keep one watch per module and check it again and again: it remembers what it saw.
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
      if (!lock || lock.token === mine?.lock.token) {
        seen = undefined;
        return lock ? { kind: "mine", lock } : { kind: "free" };
      }
      const beat = (await retryWhileBusy(() => readJson(paths.lockBeat(lock.token), HeartbeatFile)))?.beat;
      const now = clock();
      seen = observe(seen, lock.token, beat, now);
      return judge(lock, seen, now, timing);
    },
  };
}

function observe(seen: Seen | undefined, token: string, beat: number | undefined, now: number): Seen {
  if (seen?.token !== token) return { token, beat, quietSince: now, moved: false };
  if (seen.beat === beat) return seen;
  return { token, beat, quietSince: now, moved: true };
}

function judge(lock: LockFile, { quietSince, moved }: Seen, now: number, { beatEvery, staleAfter }: LockTiming): LockState {
  const quiet = now - quietSince;
  if (quiet >= staleAfter) return { kind: "theirs-stale", lock };
  // One late beat, such as on a slow network drive, doesn't count as stopped.
  if (moved && quiet < 2 * beatEvery) return { kind: "theirs-alive", lock };
  return { kind: "theirs-checking", lock, staleAt: quietSince + staleAfter };
}
