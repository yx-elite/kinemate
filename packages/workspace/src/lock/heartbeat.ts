import { rm } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";
import { HeartbeatFile } from "@kinemate/schema";
import { writeJsonSafely } from "../fs/write-json-safely.ts";
import { modulePaths } from "../paths.ts";
import { type HeldLock, isStillMine, LOCK_TIMING, type LockTiming } from "./lock.ts";

export type Heartbeat = { stop(): Promise<void> };

/**
 * Rewrites the lock's heartbeat now and every `beatEvery` ms, in the background: nothing waits for
 * it. Once the lock is no longer yours, it removes its file and stops by itself.
 */
export function startHeartbeat(held: HeldLock, { beatEvery }: LockTiming = LOCK_TIMING): Heartbeat {
  const file = modulePaths(held.root, held.moduleId).lockBeat(held.lock.token);
  const stopped = new AbortController();
  const running = (async () => {
    for (let beat = 0; ; beat++) {
      try {
        if (!(await isStillMine(held))) {
          await rm(file, { force: true });
          return;
        }
        await writeJsonSafely(file, HeartbeatFile, { format: 1, beat });
      } catch {
        // A missed beat is fine: others wait the whole stale limit, and the next beat comes soon.
      }
      try {
        // ref: false, so a heartbeat never keeps the program running by itself.
        await sleep(beatEvery, undefined, { signal: stopped.signal, ref: false });
      } catch {
        return;
      }
    }
  })();
  return {
    async stop() {
      stopped.abort();
      await running;
    },
  };
}
