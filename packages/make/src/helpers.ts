import type { ChildProcess } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { startProgram, type StartedProgram, stopProgram } from "@kinemate/programs";

// The Python side needs some seconds only to load its geometry library. So a few of its programs stay there and take one job after the
// other: `python -m kinemate_maker --serve` reads the folder of each job from a line, and says when its answer is there.

/** How many work at once at most, so the computer stays cool and free for you, and how long one waits for a next job, in ms. */
const [MOST, WAITS_MS] = [2, 90_000];
const DONE = "KINEMATE DONE ";

type Helper = { child: ChildProcess; room: string; lines: AsyncIterator<string>; ended: StartedProgram["ended"]; timer?: NodeJS.Timeout };
const idle = new Map<string, Helper[]>();
/** How many work now, and the jobs that wait for their turn. */
let busy = 0;
const queue: (() => void)[] = [];

const environment = () => ({ PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: process.env.TMPDIR, USERPROFILE: process.env.USERPROFILE, TEMP: process.env.TEMP, TMP: process.env.TMP, SYSTEMROOT: process.env.SYSTEMROOT, PYTHONUTF8: "1" });

async function start(python: string): Promise<Helper> {
  const room = await mkdtemp(path.join(tmpdir(), "kinemate-maker-"));
  const { child, lines, ended } = await startProgram(python, ["-m", "kinemate_maker", "--serve"], { env: environment(), errorLog: path.join(room, "errors.txt"), input: true });
  // A program that just ended takes no more words. Its end is heard elsewhere.
  child.stdin!.on("error", () => {});
  void ended.then(() => rm(room, { recursive: true, force: true }));
  return { child, room, ended, lines: lines[Symbol.asyncIterator]() };
}

/** Keeps a program for the next job, for a while. */
function rest(python: string, helper: Helper) {
  const waiting = (idle.get(python) ?? []).filter(({ child }) => child.exitCode === null);
  if (waiting.length >= MOST) return void stopProgram(helper.child);
  helper.timer = setTimeout(() => {
    idle.set(python, (idle.get(python) ?? []).filter((one) => one !== helper));
    void stopProgram(helper.child);
  }, WAITS_MS);
  helper.timer.unref();
  idle.set(python, [...waiting, helper]);
}

/** Starts a program before there is a job, so the first one finds it loaded. */
export async function warmUp(python: string) {
  if ((idle.get(python) ?? []).length === 0) await start(python).then((helper) => rest(python, helper), () => {});
}

/** Runs the job in `folder`. Settles when it is done, with why it ended without an answer when it did. `signal` ends it at once. */
export async function runJob(python: string, folder: string, timeoutMs: number, signal?: AbortSignal): Promise<{ timedOut: boolean; why: string }> {
  if (busy >= MOST) await new Promise<void>((resolve) => queue.push(resolve));
  else busy++;
  try {
    return signal?.aborted ? DROPPED : await doJob(python, folder, timeoutMs, signal);
  } finally {
    // The next one takes this one's place.
    const next = queue.shift();
    if (next) next();
    else busy--;
  }
}

const DROPPED = { timedOut: false, why: "It was stopped." };

async function doJob(python: string, folder: string, timeoutMs: number, signal?: AbortSignal): Promise<{ timedOut: boolean; why: string }> {
  const waiting = idle.get(python)?.findLast(({ child }) => child.exitCode === null && child.signalCode === null);
  if (waiting) {
    clearTimeout(waiting.timer);
    idle.set(python, idle.get(python)!.filter((one) => one !== waiting));
  }
  const helper = waiting ?? (await start(python));
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    void stopProgram(helper.child);
  }, timeoutMs);
  const halt = () => void stopProgram(helper.child);
  signal?.addEventListener("abort", halt, { once: true });
  if (signal?.aborted) halt();
  const errors = path.join(helper.room, "errors.txt");
  try {
    if (!helper.child.stdin!.write(`${folder}\n`)) await Promise.race([once(helper.child.stdin!, "drain"), helper.ended]);
    for (;;) {
      const { value, done } = await helper.lines.next();
      if (done) break;
      if (value.startsWith(DONE)) {
        rest(python, helper);
        return { timedOut, why: "" };
      }
    }
    if (signal?.aborted) return DROPPED;
    return { timedOut, why: (await readFile(errors, "utf8").catch(() => "")).trim().split("\n").at(-1) ?? "" };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", halt);
  }
}
