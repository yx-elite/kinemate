// The lock stress test: separate programs race for one module's lock on a real disk.
// Run it with `pnpm test:race`. Set KINEMATE_RACE_FOLDER to race somewhere else, such as a network
// share (\\server\share). It prints a RESULT line and exits with 1 when the lock failed.
import { type ChildProcess, fork } from "node:child_process";
import { mkdir, mkdtemp, readdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { takeLock } from "../../src/lock/take-lock.ts";
import { modulePaths } from "../../src/paths.ts";
import type { Job, Tally, TakeOverReport } from "./racer.ts";

const MODULE = "infeed";
const RACERS = 4;
const ATTEMPTS = 300;
const STORM_ROUNDS = 50;
const NUMBERED_EACH = 20;
// A short stale limit, so the crash test takes seconds instead of minutes.
const CRASH_TIMING = { beatEvery: 500, staleAfter: 3_000 };
// Longer than the stale limit: only the heartbeat keeps the builder's lock.
const ALIVE_MS = 4_000;

const base = await mkdtemp(path.join(process.env.KINEMATE_RACE_FOLDER || os.tmpdir(), "km-race-"));
const running: ChildProcess[] = [];
try {
  await newModule(MODULE);
  const race = await raceForLock();
  const storm = await takeOverStorm();
  const numbering = await numberFolders();
  // Each takeover gets its own module, because its winner keeps the lock.
  const crash = await crashAndTakeOver(await newModule("crash"));
  const deadClaim = await leftoverAndTakeOver(await newModule("dead-claim"), "crash-mid-end");
  const emptyLock = await leftoverAndTakeOver(await newModule("empty-lock"), "crash-mid-take");
  const platform = `${os.platform()} ${os.release()}`;
  const result = { platform, node: process.version, folder: base, race, storm, numbering, crash, dead_claim: deadClaim, empty_lock: emptyLock };
  console.log(`RESULT ${JSON.stringify(result, null, 2)}`);

  // The builder's last beat can come up to one beat before it crashes.
  const lowest = CRASH_TIMING.staleAfter - CRASH_TIMING.beatEvery - 100;
  const problems = [
    race.two_builders_at_once > 0 && "race: two builders at once",
    race.errors.length > 0 && "race: unexpected errors",
    storm.rounds_with_one_takeover !== STORM_ROUNDS && "storm: a round without exactly one takeover",
    storm.two_builders_at_once > 0 && "storm: two builders at once",
    storm.errors.length > 0 && "storm: unexpected errors",
    (numbering.different_numbers !== numbering.on_disk || numbering.on_disk !== RACERS * NUMBERED_EACH) && "numbering: two folders got the same number",
    !crash.blocked_until_crash && "crash: taken while the builder was alive",
    ...takeOverProblems("crash", crash, lowest),
    // The takers start watching after the crash, so they see what it left for the whole stale limit.
    ...takeOverProblems("dead claim", deadClaim, CRASH_TIMING.staleAfter),
    ...takeOverProblems("empty lock", emptyLock, CRASH_TIMING.staleAfter),
  ].filter(Boolean);
  console.log(problems.length ? `FAIL\n${problems.join("\n")}` : "PASS");
  process.exitCode = problems.length ? 1 : 0;
} finally {
  for (const racer of running) racer.kill();
  await rm(base, { recursive: true, force: true, maxRetries: 5 });
}

/** Every racer tries to take and release the lock again and again. */
async function raceForLock() {
  const racers = await startRacers(RACERS);
  const startAt = Date.now() + 20;
  const tallies = await Promise.all(racers.map((racer) => ask<Tally>(racer, { kind: "race", root: base, moduleId: MODULE, attempts: ATTEMPTS, startAt })));
  stop(racers);
  return {
    processes: RACERS,
    attempts_each: ATTEMPTS,
    times_held: tallies.map((tally) => tally.holds.length),
    two_builders_at_once: overlaps(tallies),
    errors: tallies.flatMap((tally) => tally.errors),
  };
}

/** Each round a builder vanishes, and every racer takes over its stale lock at once. */
async function takeOverStorm() {
  const racers = await startRacers(RACERS);
  const tallies: Tally[] = [];
  let roundsWithOneTakeover = 0;
  for (let round = 0; round < STORM_ROUNDS; round++) {
    // A builder that took the lock and stopped: no heartbeat, no release.
    const stale = (await takeLock(base, MODULE)).lock;
    const startAt = Date.now() + 20;
    const round_ = await Promise.all(racers.map((racer) => ask<Tally>(racer, { kind: "storm", root: base, moduleId: MODULE, stale, startAt })));
    if (round_.reduce((sum, tally) => sum + tally.tookOver, 0) === 1) roundsWithOneTakeover++;
    tallies.push(...round_);
  }
  stop(racers);
  return {
    processes: RACERS,
    rounds: STORM_ROUNDS,
    rounds_with_one_takeover: roundsWithOneTakeover,
    times_held: tallies.reduce((sum, tally) => sum + tally.holds.length, 0),
    two_builders_at_once: overlaps(tallies),
    errors: tallies.flatMap((tally) => tally.errors),
  };
}

/** Every racer moves finished versions into place at the same moment, as saving versions does. Each must get its own number. */
async function numberFolders() {
  const moduleId = await newModule("numbering");
  const { versions } = modulePaths(base, moduleId);
  await mkdir(versions);
  const racers = await startRacers(RACERS);
  // Long enough for every racer to make its versions first.
  const startAt = Date.now() + 500;
  const names = await Promise.all(racers.map((racer) => ask<string[]>(racer, { kind: "number", root: base, moduleId, count: NUMBERED_EACH, startAt })));
  stop(racers);
  return { processes: RACERS, folders_each: NUMBERED_EACH, different_numbers: new Set(names.flat()).size, on_disk: (await readdir(versions)).length };
}

/** A builder holds the lock and beats, then crashes. Three others wait to take over. */
async function crashAndTakeOver(moduleId: string) {
  const [builder] = await startRacers(1);
  await ask(builder, { kind: "build", root: base, moduleId, timing: CRASH_TIMING });
  const takers = await startRacers(3);
  const reports = askToTakeOver(takers, moduleId);
  await sleep(ALIVE_MS);
  const crashedAt = Date.now();
  builder.kill("SIGKILL");
  return summarize(takers, reports, crashedAt);
}

/** A program crashes halfway through ending or taking the lock, and leaves a claim or an empty lock.json. */
async function leftoverAndTakeOver(moduleId: string, kind: "crash-mid-end" | "crash-mid-take") {
  const [crasher] = await startRacers(1);
  const exited = new Promise((resolve) => crasher.once("exit", resolve));
  crasher.send({ kind, root: base, moduleId } satisfies Job);
  await exited;
  const takers = await startRacers(3);
  // The takers count the stale limit from when they start watching, and starting a program can take
  // a second or more on a busy computer.
  const watchingFrom = Date.now();
  return summarize(takers, askToTakeOver(takers, moduleId), watchingFrom);
}

function askToTakeOver(takers: ChildProcess[], moduleId: string): Promise<TakeOverReport[]> {
  return Promise.all(takers.map((taker) => ask<TakeOverReport>(taker, { kind: "take-over", root: base, moduleId, timing: CRASH_TIMING })));
}

/** `since`: the crash, or when the takers started watching if they started after it. */
async function summarize(takers: ChildProcess[], reports: Promise<TakeOverReport[]>, since: number) {
  const timeout = sleep(30_000, undefined, { ref: false }).then(() => Promise.reject(new Error("Nobody took over within 30 s.")));
  const done = await Promise.race([reports, timeout]);
  stop(takers);
  const winner = done.find((report) => report.won);
  return {
    stale_limit_ms: CRASH_TIMING.staleAfter,
    blocked_until_crash: done.every((report) => report.blocked && report.at >= since),
    winners: done.filter((report) => report.won).length,
    takeover_ms: winner ? winner.at - since : Number.NaN,
    taken_over_from: winner?.takenOverFrom ?? null,
    two_builders_at_once: overlaps(done),
    errors: done.flatMap((report) => report.errors),
  };
}

function takeOverProblems(name: string, result: Awaited<ReturnType<typeof summarize>>, lowest: number) {
  const ms = result.takeover_ms;
  return [
    result.winners !== 1 && `${name}: not exactly one takeover`,
    result.two_builders_at_once > 0 && `${name}: two builders at once`,
    result.errors.length > 0 && `${name}: unexpected errors`,
    (ms < lowest || ms > CRASH_TIMING.staleAfter + 2_000) && `${name}: takeover outside the stale limit`,
  ];
}

async function newModule(moduleId: string): Promise<string> {
  await mkdir(modulePaths(base, moduleId).root, { recursive: true });
  return moduleId;
}

async function startRacers(count: number): Promise<ChildProcess[]> {
  return Promise.all(
    Array.from({ length: count }, async (_, index) => {
      const racer = fork(path.join(import.meta.dirname, "racer.ts"), {
        stdio: ["ignore", "inherit", "inherit", "ipc"],
        // Each racer is another person, so none of them sees a lock of another as its own.
        env: { ...process.env, KINEMATE_USER: `Racer ${index + 1}` },
      });
      running.push(racer);
      await answer(racer);
      return racer;
    }),
  );
}

function ask<T>(racer: ChildProcess, job: Job): Promise<T> {
  const answered = answer<T>(racer);
  racer.send(job);
  return answered;
}

function answer<T>(racer: ChildProcess): Promise<T> {
  return new Promise((resolve, reject) => {
    const exited = (code: number | null) => reject(new Error(`A racer stopped early, with exit code ${code}.`));
    racer.once("exit", exited);
    racer.once("message", (message) => {
      racer.off("exit", exited);
      resolve(message as T);
    });
  });
}

function stop(racers: ChildProcess[]): void {
  for (const racer of racers) racer.disconnect();
}

/** How many times one racer became the builder while another still was. */
function overlaps(tallies: Pick<Tally, "holds">[]): number {
  const holds = tallies.flatMap((tally) => tally.holds).sort((a, b) => a[0] - b[0]);
  let count = 0;
  let end = -Infinity;
  for (const [from, to] of holds) {
    if (from < end) count++;
    end = Math.max(end, to);
  }
  return count;
}
