// One program in the lock race. race.ts starts several of these, sends each one jobs, and reads
// back what it saw. Each program stands for another person on another computer.
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import type { LockFile } from "@kinemate/schema";
import { LockHeldError } from "../../src/errors.ts";
import { createNewFile } from "../../src/fs/create-new.ts";
import { moveToNextNumberedFolder } from "../../src/fs/numbered-folders.ts";
import { startHeartbeat } from "../../src/lock/heartbeat.ts";
import { assertStillMine, type HeldLock, type LockTiming } from "../../src/lock/lock.ts";
import { releaseLock, takeLock, takeOver } from "../../src/lock/take-lock.ts";
import { watchLock } from "../../src/lock/watch-lock.ts";
import { modulePaths } from "../../src/paths.ts";
import { versionsIn } from "../../src/versions.ts";

type Target = { root: string; moduleId: string };

export type Job =
  /** Try to take the lock `attempts` times, holding it briefly each time it works. */
  | (Target & { kind: "race"; attempts: number; startAt: number })
  /** Take over `stale` at about the same moment as the others, then try to take the lock a few more times. */
  | (Target & { kind: "storm"; stale: LockFile; startAt: number })
  /** Take the lock and keep its heartbeat going until this program is killed. */
  | (Target & { kind: "build"; timing: LockTiming })
  /** Watch the lock, take it over once it is stale, build briefly, and keep the lock. */
  | (Target & { kind: "take-over"; timing: LockTiming })
  /** Take the lock, then exit right after claiming its end, like a crash halfway through a release. */
  | (Target & { kind: "crash-mid-end" })
  /** Exit right after making lock.json, before filling it in, like a crash halfway through takeLock. */
  | (Target & { kind: "crash-mid-take" })
  /** Make `count` versions, then move them into place at once, starting at `startAt`, as saving does, and say which numbers they got. */
  | (Target & { kind: "number"; count: number; startAt: number });

/** `holds` are the [from, to) times, in `steadyNow` milliseconds, when this program was the builder. */
export type Tally = { holds: [number, number][]; tookOver: number; errors: string[] };

/** `blocked`: the lock was held when this program started. `holds` as in Tally. */
export type TakeOverReport = { blocked: boolean; won: boolean; at: number; takenOverFrom: string | null; holds: [number, number][]; errors: string[] };

const HOLD_MS = 3;
const POLL_MS = 100;

process.on("message", async (job: Job) => process.send?.(await run(job)));
process.on("disconnect", () => process.exit(0));
process.send?.("ready");

async function run(job: Job): Promise<Tally | TakeOverReport | "holding" | string[]> {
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
      await tryToBuild(tally, () => takeOver(job.root, job.moduleId, { kind: "theirs-stale", lock: job.stale, claim: 0 }));
      for (let attempt = 0; attempt < 3; attempt++) await tryToBuild(tally, () => takeLock(job.root, job.moduleId));
      return tally;
    }
    case "build":
      startHeartbeat(await takeLock(job.root, job.moduleId), job.timing);
      return "holding";
    case "take-over":
      return watchAndTakeOver(job);
    case "crash-mid-end": {
      const held = await takeLock(job.root, job.moduleId);
      await createNewFile(modulePaths(job.root, job.moduleId).lockEnding(held.lock.token, 0), "");
      return process.exit(1);
    }
    case "number": {
      const versions = versionsIn(modulePaths(job.root, job.moduleId));
      const made = await Promise.all(
        Array.from({ length: job.count }, async () => {
          const folder = path.join(versions.parent, `.saving-${randomUUID()}`);
          await mkdir(folder);
          await writeFile(path.join(folder, "version.json"), "{}");
          return folder;
        }),
      );
      await sleepUntil(job.startAt);
      return Promise.all(made.map((folder) => moveToNextNumberedFolder(folder, versions)));
    }
    case "crash-mid-take": {
      const paths = modulePaths(job.root, job.moduleId);
      await mkdir(paths.lockBeats, { recursive: true });
      await createNewFile(paths.lock, "");
      return process.exit(1);
    }
  }
}

function newTally(): Tally {
  return { holds: [], tookOver: 0, errors: [] };
}

/** Builds briefly, then gives the lock back, so the next racer can take it. */
async function tryToBuild(tally: Tally, take: () => Promise<HeldLock>): Promise<void> {
  const held = await buildBriefly(tally, take);
  if (held) await releaseLock(held).catch((error: unknown) => tally.errors.push(describe(error)));
}

/** Takes the lock with `take`, then checks it is still ours before and after a short "write". Returns the lock, still held. */
async function buildBriefly(tally: Tally, take: () => Promise<HeldLock>): Promise<HeldLock | undefined> {
  let held: HeldLock | undefined;
  try {
    held = await take();
    const from = steadyNow();
    if (held.lock.takenOverFrom) tally.tookOver++;
    await assertStillMine(held);
    await sleep(HOLD_MS);
    await assertStillMine(held);
    tally.holds.push([from, steadyNow()]);
  } catch (error) {
    if (!(error instanceof LockHeldError)) tally.errors.push(describe(error));
  }
  return held;
}

async function watchAndTakeOver({ root, moduleId, timing }: Target & { timing: LockTiming }): Promise<TakeOverReport> {
  // The lock is held now, so this must fail, and its error names the lock to wait for.
  const holder = await takeLock(root, moduleId).then(
    () => undefined,
    (error: unknown) => (error instanceof LockHeldError ? error.lock : undefined),
  );
  const tally = newTally();
  const won: { at?: number; held?: HeldLock } = {};
  const watch = watchLock(root, moduleId, { timing });
  for (;;) {
    const state = await watch.check();
    // Someone else replaced the lock first.
    if (state.kind === "free" || state.lock.token !== holder?.token) break;
    if (state.kind === "theirs-stale" || state.kind === "unknown-stale") {
      // Builds briefly like any racer, so two winners would show as two builders at once. Keeps the
      // lock, as a real builder would: a taker that comes late must find it held, not free.
      await buildBriefly(tally, async () => {
        won.held = await takeOver(root, moduleId, state);
        won.at = Date.now();
        return won.held;
      });
      break;
    }
    await sleep(POLL_MS);
  }
  return {
    blocked: holder !== undefined,
    won: won.held !== undefined,
    at: won.at ?? Date.now(),
    takenOverFrom: won.held?.lock.takenOverFrom?.user ?? null,
    holds: tally.holds,
    errors: tally.errors,
  };
}

/**
 * One clock for every racer on this computer. Date.now() is each program's own copy of the clock, and
 * on Windows two copies can differ by a millisecond or more: a quick handover then looks like two
 * builders at once.
 */
function steadyNow(): number {
  return Number(process.hrtime.bigint()) / 1e6;
}

function sleepUntil(time: number): Promise<void> {
  return sleep(Math.max(0, time - Date.now()));
}

function describe(error: unknown): string {
  const code = (error as { code?: string }).code;
  return error instanceof Error ? `${code ?? error.name}: ${error.message}` : String(error);
}
