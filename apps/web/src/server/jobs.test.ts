import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { estimateStep, type JobEnd } from "@kinemate/geometry";
import { modulePaths } from "@kinemate/workspace";
import { describe, expect, it } from "vitest";
import { createJobs, type JobWork } from "./jobs";

const moduleRef = (moduleId: string) => ({ root: "/workspace", moduleId });

/** Work that runs until the test ends it, or until it is cancelled. */
function controlled() {
  let finish: (end: JobEnd) => void = () => {};
  let started = false;
  const work: JobWork = (signal) =>
    new Promise((resolve) => {
      started = true;
      finish = resolve;
      signal.addEventListener("abort", () => resolve({ state: "cancelled" }));
    });
  return { work, started: () => started, finish: (end: JobEnd) => finish(end) };
}

describe("the job queue", () => {
  it("runs two scans of two modules at once while a second heavy job waits for the first", async () => {
    const jobs = createJobs();
    const heavy = [controlled(), controlled()];
    const scans = [controlled(), controlled()];
    jobs.add(moduleRef("infeed"), { kind: "process", revision: "rev01", work: heavy[0].work });
    jobs.add(moduleRef("infeed"), { kind: "process", revision: "rev02", work: heavy[1].work });
    jobs.add(moduleRef("infeed"), { kind: "scan", revision: "rev03", work: scans[0].work });
    jobs.add(moduleRef("gripper"), { kind: "scan", revision: "rev01", work: scans[1].work });

    expect([heavy[0].started(), heavy[1].started(), scans[0].started(), scans[1].started()]).toEqual([true, false, true, true]);
    expect((await jobs.list(moduleRef("infeed"))).map((job) => job.state)).toEqual(["running", "waiting", "running"]);

    heavy[0].finish({ state: "done", peakMemory: 1 });
    await Promise.resolve();
    await Promise.resolve();
    expect(heavy[1].started()).toBe(true);
    expect((await jobs.list(moduleRef("infeed"))).map((job) => job.revision)).toEqual(["rev02", "rev03"]);
  });

  it("never queues the same job twice, and runs a failed one again when asked", async () => {
    const jobs = createJobs();
    const first = controlled();
    const id = jobs.add(moduleRef("infeed"), { kind: "scan", revision: "rev01", work: first.work });
    expect(jobs.add(moduleRef("infeed"), { kind: "scan", revision: "rev01", work: controlled().work })).toBe(id);

    first.finish({ state: "failed", code: "CRASHED", message: "It stopped.", log: ["last line"] });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(await jobs.list(moduleRef("infeed"))).toEqual([
      {
        id,
        kind: "scan",
        revision: "rev01",
        state: "failed",
        step: null,
        count: null,
        progress: null,
        secondsLeft: null,
        seconds: null,
        elsewhere: null,
        error: { code: "CRASHED", message: "It stopped.", log: ["last line"] },
      },
    ]);

    const again = controlled();
    expect(jobs.add(moduleRef("infeed"), { kind: "scan", revision: "rev01", work: again.work })).not.toBe(id);
    expect(again.started()).toBe(true);
  });

  it("shows the step and the count the worker sends", async () => {
    const jobs = createJobs();
    jobs.add(moduleRef("infeed"), {
      kind: "scan",
      revision: "rev01",
      work: (_, onMessage) => {
        onMessage({ type: "step", step: "triangles" });
        onMessage({ type: "count", done: 412, total: 991 });
        return new Promise(() => {});
      },
    });
    expect((await jobs.list(moduleRef("infeed")))[0]).toMatchObject({ state: "running", step: "triangles", count: { done: 412, total: 991 } });
  });

  it.each<JobEnd>([
    { state: "done", peakMemory: 1 },
    { state: "failed", code: "NOT_STEP", message: "This file is not a STEP file.", log: [] },
  ])("processes a revision only once its scan has ended ($state)", async (end) => {
    const jobs = createJobs();
    const scan = controlled();
    const processing = controlled();
    jobs.add(moduleRef("infeed"), { kind: "scan", revision: "rev01", work: scan.work });
    jobs.add(moduleRef("infeed"), { kind: "process", revision: "rev01", work: processing.work });
    expect((await jobs.list(moduleRef("infeed"))).map((job) => job.state)).toEqual(["running", "waiting"]);

    scan.finish(end);
    await expect.poll(() => processing.started()).toBe(true);
  });

  it("cancel stops a running job and waits for it, and drops a waiting one", async () => {
    const jobs = createJobs();
    const running = controlled();
    const waiting = controlled();
    jobs.add(moduleRef("infeed"), { kind: "process", revision: "rev01", work: running.work });
    jobs.add(moduleRef("infeed"), { kind: "process", revision: "rev02", work: waiting.work });
    await jobs.cancelModule(moduleRef("infeed"));
    expect((await jobs.list(moduleRef("infeed")))).toEqual([]);
    expect(waiting.started()).toBe(false);
  });

  it("estimates a step that can't count from the time it has run, and never shows more than 95 %", async () => {
    let now = 0;
    const jobs = createJobs({ clock: () => now });
    const bytes = 500_000_000;
    jobs.add(moduleRef("infeed"), {
      kind: "process",
      revision: "rev01",
      bytes,
      work: (_, onMessage) => {
        onMessage({ type: "step", step: "read" });
        return new Promise(() => {});
      },
    });
    const expected = estimateStep("read", bytes, 0)!.secondsLeft;
    const at = async (seconds: number) => {
      now = seconds * 1000;
      return (await jobs.list(moduleRef("infeed")))[0];
    };
    expect(await at(expected / 2)).toMatchObject({ progress: 0.5, secondsLeft: expected / 2, seconds: expected / 2 });
    expect(await at(expected * 3)).toMatchObject({ progress: 0.95, secondsLeft: 0 });
  });

  it("shows a job another computer runs, and leaves out a job.json of this computer", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "km-jobs-"));
    try {
      const you = { user: "Engineer B", computer: "Computer B" };
      for (const [id, person] of [["a", { user: "Engineer A", computer: "Computer A" }], ["b", you]] as const) {
        const folder = modulePaths(root, "infeed").revisionCache("rev01").job(id);
        await mkdir(folder, { recursive: true });
        await writeFile(path.join(folder, "job.json"), JSON.stringify({ format: 1, person, kind: "process", startedAt: new Date().toISOString(), step: "shapes", beat: 3 }));
      }
      const jobs = createJobs({ you });
      expect(await jobs.list({ root, moduleId: "infeed" })).toEqual([
        expect.objectContaining({ kind: "process", revision: "rev01", state: "running", step: "shapes", elsewhere: { user: "Engineer A", computer: "Computer A" } }),
      ]);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
