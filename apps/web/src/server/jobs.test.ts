import type { JobEnd } from "@kinemate/geometry";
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
    jobs.add(moduleRef("infeed"), { kind: "scan", revision: "rev01", lane: "heavy", work: heavy[0].work });
    jobs.add(moduleRef("infeed"), { kind: "scan", revision: "rev02", lane: "heavy", work: heavy[1].work });
    jobs.add(moduleRef("infeed"), { kind: "scan", revision: "rev03", lane: "quick", work: scans[0].work });
    jobs.add(moduleRef("gripper"), { kind: "scan", revision: "rev01", lane: "quick", work: scans[1].work });

    expect([heavy[0].started(), heavy[1].started(), scans[0].started(), scans[1].started()]).toEqual([true, false, true, true]);
    expect(jobs.list(moduleRef("infeed")).map((job) => job.state)).toEqual(["running", "waiting", "running"]);

    heavy[0].finish({ state: "done", peakMemory: 1 });
    await Promise.resolve();
    await Promise.resolve();
    expect(heavy[1].started()).toBe(true);
    expect(jobs.list(moduleRef("infeed")).map((job) => job.revision)).toEqual(["rev02", "rev03"]);
  });

  it("never queues the same job twice, and runs a failed one again when asked", async () => {
    const jobs = createJobs();
    const first = controlled();
    const id = jobs.add(moduleRef("infeed"), { kind: "scan", revision: "rev01", lane: "quick", work: first.work });
    expect(jobs.add(moduleRef("infeed"), { kind: "scan", revision: "rev01", lane: "quick", work: controlled().work })).toBe(id);

    first.finish({ state: "failed", code: "CRASHED", message: "It stopped.", log: ["last line"] });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(jobs.list(moduleRef("infeed"))).toEqual([
      { id, kind: "scan", revision: "rev01", state: "failed", step: null, count: null, error: { code: "CRASHED", message: "It stopped.", log: ["last line"] } },
    ]);

    const again = controlled();
    expect(jobs.add(moduleRef("infeed"), { kind: "scan", revision: "rev01", lane: "quick", work: again.work })).not.toBe(id);
    expect(again.started()).toBe(true);
  });

  it("shows the step and the count the worker sends", () => {
    const jobs = createJobs();
    jobs.add(moduleRef("infeed"), {
      kind: "scan",
      revision: "rev01",
      lane: "quick",
      work: (_, onMessage) => {
        onMessage({ type: "step", step: "triangles" });
        onMessage({ type: "count", done: 412, total: 991 });
        return new Promise(() => {});
      },
    });
    expect(jobs.list(moduleRef("infeed"))[0]).toMatchObject({ state: "running", step: "triangles", count: { done: 412, total: 991 } });
  });

  it("cancel stops a running job and waits for it, and drops a waiting one", async () => {
    const jobs = createJobs();
    const running = controlled();
    const waiting = controlled();
    const first = jobs.add(moduleRef("infeed"), { kind: "scan", revision: "rev01", lane: "heavy", work: running.work });
    jobs.add(moduleRef("infeed"), { kind: "scan", revision: "rev02", lane: "heavy", work: waiting.work });
    await jobs.cancelModule(moduleRef("infeed"));
    expect(jobs.list(moduleRef("infeed"))).toEqual([]);
    expect(waiting.started()).toBe(false);
    expect(first).toBeTruthy();
  });
});
