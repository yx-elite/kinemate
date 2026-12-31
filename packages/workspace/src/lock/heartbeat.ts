import { rm } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";
import { HeartbeatFile } from "@kinemate/schema";
import { writeJsonSafely } from "../fs/write-json-safely.ts";
import { newerIn } from "../newer.ts";
import { modulePaths } from "../paths.ts";
import { type HeldLock, LOCK_TIMING, lockStanding, type LockTiming } from "./lock.ts";
import { releaseLock } from "./take-lock.ts";

export type Heartbeat = { stop(): Promise<void> };

/**
 * Rewrites the lock's heartbeat now and every `beatEvery` ms, in the background: nothing waits for
 * it. Once the lock is no longer yours, it removes its file and stops by itself. When a newer Kinemate's file came into
 * the module, it lets the lock go: you can save nothing beside it (`assertStillMine`), and a newer Kinemate can build at once.
 */
export function startHeartbeat(held: HeldLock, { beatEvery }: LockTiming = LOCK_TIMING): Heartbeat {
  const file = modulePaths(held.root, held.moduleId).lockBeat(held.lock.token);
  // lock-beats/ is there as long as the module is, so a beat never makes it: a deleted module must not come back.
  const write = async (beat: number) => {
    if (await newerIn(held.root, held.moduleId)) await releaseLock(held);
    else await writeJsonSafely(file, HeartbeatFile, { format: 1, beat }, { makeFolder: false });
  };
  return beatWhileMine(held, beatEvery, write, () => rm(file, { force: true }));
}

/** A beat in the background. `now` beats at once instead of at the next beat. */
export type Beat = Heartbeat & { now(): void };

/**
 * Calls `write` with the beat's number now and every `every` ms, in the background, and checks
 * before each one that the lock is still yours. Once it is lost, it calls `lost` and stops by itself,
 * so a beat never writes into a module after a takeover. While the workspace is away it skips beats,
 * and goes on once it is back.
 */
export function beatWhileMine(held: HeldLock, every: number, write: (beat: number) => Promise<void>, lost = async () => {}): Beat {
  const stopped = new AbortController();
  let woken = new AbortController();
  const running = (async () => {
    for (let beat = 0; ; beat++) {
      try {
        const standing = await lockStanding(held);
        if (standing === "lost") {
          await lost();
          return;
        }
        if (standing === "mine") await write(beat);
      } catch {
        // A missed beat is fine: others wait the whole stale limit, and the next beat comes soon.
      }
      try {
        // ref: false, so a beat never keeps the program running by itself.
        await sleep(every, undefined, { signal: AbortSignal.any([stopped.signal, woken.signal]), ref: false });
      } catch {
        if (stopped.signal.aborted) return;
        woken = new AbortController();
      }
    }
  })();
  return {
    now: () => woken.abort(),
    async stop() {
      stopped.abort();
      await running;
    },
  };
}
