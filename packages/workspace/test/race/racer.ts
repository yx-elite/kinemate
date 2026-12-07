// One program in the lock race. race.ts starts several of these, sends each one jobs, and reads
// back what it saw. Each program stands for another person on another computer.
import { setTimeout as sleep } from "node:timers/promises";
import type { LockFile } from "@kinemate/schema";
import { LockHeldError } from "../../src/errors.ts";
import { startHeartbeat } from "../../src/lock/heartbeat.ts";
import { assertStillMine, type HeldLock, type LockTiming } from "../../src/lock/lock.ts";
import { releaseLock, takeLock, takeOver } from "../../src/lock/take-lock.ts";
import { watchLock } from "../../src/lock/watch-lock.ts";

type Target = { root: string; moduleId: string };

export type Job =
  /** Try to take the lock `attempts` times, holding it briefly each time it works. */
  | (Target & { kind: "race"; attempts: number; startAt: number })
  /** Take over `stale` at about the same moment as the others, then try to take the lock a few more times. */
  | (Target & { kind: "storm"; stale: LockFile; startAt: number })
  /** Take the lock and keep its heartbeat going until this program is killed. */
  | (Target & { kind: "build"; timing: LockTiming })
  /** Watch the lock, and take it over once it is stale. */
  | (Target & { kind: "take-over"; timing: LockTiming });

/** `holds` are the [from, to) times, on this computer's clock, when this program was the builder. */
export type Tally = { holds: [number, number][]; tookOver: number; blocked: number; errors: string[] };

export type TakeOverReport = { blockedWhileAlive: boolean; won: boolean; at: number; takenOverFrom: string | null };

const HOLD_MS = 3;
const POLL_MS = 100;

process.on("message", async (job: Job) => process.send?.(await run(job)));
process.on("disconnect", () => process.exit(0));
process.send?.("ready");

async function run(job: Job): Promise<Tally | TakeOverReport | "holding"> {
  switch (job.kind) {
    case "race": {
      const tally = newTally();
      await sleepUntil(job.startAt);
      for (let attempt = 0; attempt < job.attempts; attempt++) {
        await tryToBuild(tally, () => takeLock(job.root, job.moduleId));
        await sleep(Math.random() * 2);
      }
      return tally;
    }
    case "storm": {
      const tally = newTally();
      // Spread over 8 ms, so some takeovers come after the winner let go and someone took the lock fresh.
      await sleepUntil(job.startAt + Math.random() * 8);
      await tryToBuild(tally, () => takeOver(job.root, job.moduleId, { kind: "theirs-stale", lock: job.stale }));
      for (let attempt = 0; attempt < 3; attempt++) await tryToBuild(tally, () => takeLock(job.root, job.moduleId));
      return tally;
    }
    case "build":
      startHeartbeat(await takeLock(job.root, job.moduleId), job.timing);
      return "holding";
    case "take-over":
      return watchAndTakeOver(job);
  }
}

function newTally(): Tally {
  return { holds: [], tookOver: 0, blocked: 0, errors: [] };
}

/** Takes the lock with `take`, then checks it is still ours before and after a short "write". */
async function tryToBuild(tally: Tally, take: () => Promise<HeldLock>): Promise<void> {
  let held: HeldLock | undefined;
  try {
    held = await take();
    const from = Date.now();
    if (held.lock.takenOverFrom) tally.tookOver++;
    await assertStillMine(held);
    await sleep(HOLD_MS);
    await assertStillMine(held);
    tally.holds.push([from, Date.now()]);
  } catch (error) {
    if (error instanceof LockHeldError) tally.blocked++;
    else tally.errors.push(describe(error));
  }
  if (held) await releaseLock(held).catch((error: unknown) => tally.errors.push(describe(error)));
}

async function watchAndTakeOver({ root, moduleId, timing }: Target & { timing: LockTiming }): Promise<TakeOverReport> {
  // The builder is alive now, so this must fail, and its error names the lock to wait for.
  const builder = await takeLock(root, moduleId).then(
    () => undefined,
    (error: unknown) => (error instanceof LockHeldError ? error.lock : undefined),
  );
  const report = (held?: HeldLock): TakeOverReport => ({
    blockedWhileAlive: builder !== undefined,
    won: held !== undefined,
    at: Date.now(),
    takenOverFrom: held?.lock.takenOverFrom?.user ?? null,
  });
  const watch = watchLock(root, moduleId, { timing });
  for (;;) {
    const state = await watch.check();
    // Someone else replaced the builder's lock first.
    if (state.kind === "free" || state.lock.token !== builder?.token) return report();
    if (state.kind === "theirs-stale") {
      return report(
        await takeOver(root, moduleId, state).catch((error: unknown) => {
          if (error instanceof LockHeldError) return undefined;
          throw error;
        }),
      );
    }
    await sleep(POLL_MS);
  }
}

function sleepUntil(time: number): Promise<void> {
  return sleep(Math.max(0, time - Date.now()));
}

function describe(error: unknown): string {
  const code = (error as { code?: string }).code;
  return error instanceof Error ? `${code ?? error.name}: ${error.message}` : String(error);
}
