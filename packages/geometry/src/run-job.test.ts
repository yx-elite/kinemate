import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { isFile } from "@kinemate/programs";
import type { WorkerRequest } from "@kinemate/schema";
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from "vitest";
import { type ProgressMessage, runJob } from "./run-job.ts";

const STAND_IN = path.join(import.meta.dirname, "..", "test", "stand-in-worker", "stand-in-worker.mjs");
const hello: WorkerRequest = { format: 1, job: "hello" };

let folder: string;
beforeAll(() => {
  process.env.KINEMATE_WORKER = STAND_IN;
});
afterAll(() => {
  delete process.env.KINEMATE_WORKER;
});
beforeEach(async () => {
  folder = await mkdtemp(path.join(os.tmpdir(), "km-job-"));
});
afterEach(() => rm(folder, { recursive: true, force: true }));

const standIn = (mode: string) => writeFile(path.join(folder, "stand-in-mode"), mode);

const running = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

test("a job that answers right ends done", async () => {
  await expect(runJob(hello, { folder })).resolves.toMatchObject({ state: "done", peakMemory: expect.any(Number) });
});

test("a crash ends failed, with the worker's last log lines", async () => {
  await standIn("crash");
  await expect(runJob(hello, { folder })).resolves.toEqual({
    state: "failed",
    code: "CRASHED",
    message: expect.stringContaining("stopped unexpectedly"),
    log: ["stand-in: crashing on purpose"],
  });
});

test("an error the worker knows ends failed with its message", async () => {
  await standIn("error");
  await expect(runJob(hello, { folder })).resolves.toMatchObject({ state: "failed", code: "READ_FAILED", message: "The stand-in can't read this file." });
});

test("a line that is not a message stops the worker and fails the job", async () => {
  await standIn("broken");
  const messages: ProgressMessage[] = [];
  const end = await runJob(hello, { folder, onMessage: (message) => messages.push(message) });
  expect(end).toMatchObject({ state: "failed", code: "BROKEN_MESSAGE" });
  expect(messages).toEqual([{ type: "step", step: "scan" }]);
  expect(await readFile(path.join(folder, "worker.log"), "utf8")).toContain("this is not a message");
});

test("cancelling a hung job stops the worker and the program it started", async () => {
  await standIn("hang");
  const cancel = new AbortController();
  const ended = runJob(hello, { folder, signal: cancel.signal, onMessage: () => cancel.abort() });
  await expect(ended).resolves.toEqual({ state: "cancelled" });
  await expectEnded();
});

test("a cancel that comes while the worker starts still stops it", async () => {
  await standIn("hang");
  // Aborted after runJob first looked, but before it listened: the abort event has gone by.
  let looks = 0;
  const signal = { get aborted() { return looks++ > 0; }, addEventListener: () => {}, removeEventListener: () => {} } as unknown as AbortSignal;
  await expect(runJob(hello, { folder, signal })).resolves.toEqual({ state: "cancelled" });
  // runJob waits for the worker to end. It may end before it starts a program of its own.
  if (await isFile(path.join(folder, "pids.json"))) await expectEnded();
});

test("a progress handler that throws still stops the worker", async () => {
  await standIn("hang");
  const broken = () => {
    throw new Error("the screen broke");
  };
  await expect(runJob(hello, { folder, onMessage: broken })).rejects.toThrow("the screen broke");
  await expectEnded();
});

/** The hanging stand-in and the program it started both end within 3 s. */
async function expectEnded() {
  const pids: number[] = JSON.parse(await readFile(path.join(folder, "pids.json"), "utf8"));
  for (let wait = 0; wait < 30 && pids.some(running); wait++) await sleep(100);
  expect(pids.filter(running)).toEqual([]);
}

test("a missing worker fails with the way to install it", async () => {
  process.env.KINEMATE_WORKER = path.join(folder, "missing-worker");
  try {
    await expect(runJob(hello, { folder })).resolves.toMatchObject({ state: "failed", code: "WORKER_MISSING", message: expect.stringContaining("uv sync") });
  } finally {
    process.env.KINEMATE_WORKER = STAND_IN;
  }
});
