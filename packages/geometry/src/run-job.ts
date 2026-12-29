import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { startProgram, stopProgram } from "@kinemate/programs";
import { WorkerMessage, type WorkerErrorCode, type WorkerRequest } from "@kinemate/schema";
import { type Said, say } from "@kinemate/words";
import { findWorker, WorkerMissingError, type WorkerProgram } from "./find-worker.ts";
import type { ProcessingPlan } from "./memory.ts";

/** Why a job failed: the worker's own reason, or one the helper saw. */
export type JobFailure = WorkerErrorCode | "CRASHED" | "BROKEN_MESSAGE" | "WORKER_MISSING" | "WORKER_NOT_STARTED";

/** How a job ended. A failure says why, and keeps the last lines of worker.log, for **Details**. */
export type JobEnd = { state: "done"; peakMemory: number } | { state: "failed"; code: JobFailure; said: Said; log: string[] } | { state: "cancelled" };

/**
 * The messages that tell a job's progress. `done` and `error` end it, so they never get here. The
 * helper adds two for "process": `plan` first, whole file or piece by piece and why, and `piece`
 * when it starts reading piece `done` of `total`, whose cut-out is `bytes` big.
 */
export type ProgressMessage =
  | Exclude<WorkerMessage, { type: "done" } | { type: "error" }>
  | ({ type: "plan" } & ProcessingPlan)
  | { type: "piece"; done: number; total: number; bytes: number };

/** What a person reads when processing stopped for a reason they can't act on. */
export const CRASHED = say("jobs.crashed");
/** Why the worker says a job failed, for a person. */
const whyFailed = {
  NOT_STEP: () => say("jobs.notStep"),
  NO_PARTS: () => say("jobs.noParts"),
  NO_SOLIDS: () => say("jobs.noSolids"),
  READ_FAILED: () => say("jobs.cannotRead"),
  TOO_BIG: (part) => say("jobs.tooBig", { part }),
  DISK_FULL: () => say("errors.diskFull"),
} satisfies Record<WorkerErrorCode, (part: string) => Said>;
/** How many lines of worker.log a failure keeps. */
const LOG_LINES = 20;

/**
 * Runs one job in `folder`: writes request.json, starts the worker, or `program` when given, and
 * checks every line it sends against `WorkerMessage`. Progress goes to `onMessage`. Aborting `signal` stops the worker and
 * every program it started, and the job ends "cancelled". A worker that ends without `done`
 * crashed. A line that isn't a message is a worker bug: the worker is stopped and the job fails.
 */
export async function runJob(
  request: WorkerRequest,
  { folder, signal, onMessage, program = findWorker }: { folder: string; signal?: AbortSignal; onMessage?: (message: ProgressMessage) => void; program?: () => Promise<WorkerProgram> },
): Promise<JobEnd> {
  const log = path.join(folder, "worker.log");
  await writeFile(path.join(folder, "request.json"), JSON.stringify(request), "utf8");
  if (signal?.aborted) return { state: "cancelled" };

  let started;
  try {
    const worker = await program();
    // PYTHONUTF8: part names such as "Förderband" travel the same on Windows and macOS.
    started = await startProgram(worker.program, [...worker.args, folder], { env: { ...process.env, PYTHONUTF8: "1" }, errorLog: log });
  } catch (error) {
    const { code, syscall } = error as NodeJS.ErrnoException;
    const starting = syscall?.startsWith("spawn");
    // Not about the program, such as a full disk where its log goes: the queue says what it was.
    if (!starting && !(error instanceof WorkerMissingError)) throw error;
    if (starting && code !== "ENOENT") return { state: "failed", code: "WORKER_NOT_STARTED", said: say("jobs.workerNotStarted"), log: [String(error)] };
    const missing = error instanceof WorkerMissingError ? error : new WorkerMissingError();
    return { state: "failed", code: "WORKER_MISSING", said: missing.said, log: [String(error)] };
  }

  const stop = () => void stopProgram(started.child);
  signal?.addEventListener("abort", stop, { once: true });
  // The signal may have aborted while the worker started, before anything listened.
  if (signal?.aborted) stop();
  let end: JobEnd | undefined;
  try {
    for await (const line of started.lines) {
      if (!line.trim()) continue;
      const message = parse(line);
      if (!message) {
        await writeFile(log, `\nKinemate: the worker sent a line that is not a message: ${line.slice(0, 500)}\n`, { flag: "a" });
        end = { state: "failed", code: "BROKEN_MESSAGE", said: CRASHED, log: [] };
        await stopProgram(started.child);
        break;
      }
      if (message.type === "done") end = { state: "done", peakMemory: message.peakMemory };
      else if (message.type === "error") end = { state: "failed", code: message.code, said: whyFailed[message.code](message.part ?? ""), log: [] };
      else onMessage?.(message);
    }
    await started.ended;
  } finally {
    signal?.removeEventListener("abort", stop);
    // A throw above, such as from onMessage, must not leave the worker running.
    await stopProgram(started.child);
  }
  if (signal?.aborted) return { state: "cancelled" };
  end ??= { state: "failed", code: "CRASHED", said: CRASHED, log: [] };
  return end.state === "failed" ? { ...end, log: await lastLines(log) } : end;
}

function parse(line: string): WorkerMessage | undefined {
  try {
    const parsed = WorkerMessage.safeParse(JSON.parse(line));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

async function lastLines(file: string): Promise<string[]> {
  const text = await readFile(file, "utf8").catch(() => "");
  return text.split(/\r?\n/).filter((line) => line.trim()).slice(-LOG_LINES);
}
