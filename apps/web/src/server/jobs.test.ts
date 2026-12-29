import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { estimateStep, type JobEnd } from "@kinemate/geometry";
import { CACHE_RECIPE, type ModelFile, type Person, type Step } from "@kinemate/schema";
import { importStep, modulePaths, publishCache, takeLock } from "@kinemate/workspace";
import { asIs, say } from "@kinemate/words";
import { describe, expect, it, onTestFinished, vi } from "vitest";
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

    first.finish({ state: "failed", code: "CRASHED", said: asIs("It stopped."), log: ["last line"] });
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
        pieces: null,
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
    { state: "failed", code: "NOT_STEP", said: say("jobs.notStep"), log: [] },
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

  it("estimates reading the fast reopen copy at its own speed, and the STEP text again after a broken copy", async () => {
    const jobs = createJobs({ clock: () => 0 });
    const bytes = 500_000_000;
    let say: (reopen: boolean) => void = () => {};
    jobs.add(moduleRef("infeed"), {
      kind: "process",
      revision: "rev01",
      bytes,
      work: (_, onMessage) => {
        say = (reopen) => onMessage(reopen ? { type: "step", step: "read", reopen } : { type: "step", step: "read" });
        return new Promise(() => {});
      },
    });
    const secondsLeft = async () => (await jobs.list(moduleRef("infeed")))[0].secondsLeft;
    say(true);
    const fromCopy = await secondsLeft();
    say(false);
    const fromStep = await secondsLeft();
    expect(fromStep).toBe(estimateStep("read", bytes, 0)!.secondsLeft);
    expect(fromCopy).toBeLessThan(fromStep!);
  });

  it("shows that the job goes piece by piece and which piece runs, and estimates from the piece's size", async () => {
    let now = 0;
    const jobs = createJobs({ clock: () => now });
    const piece = 100_000_000;
    jobs.add(moduleRef("infeed"), {
      kind: "process",
      revision: "rev01",
      bytes: 2_000_000_000,
      work: (_, onMessage) => {
        onMessage({ type: "plan", mode: "pieces", needs: 19e9, has: 16e9, most: 1.4e9 });
        onMessage({ type: "piece", done: 2, total: 12, bytes: piece });
        onMessage({ type: "step", step: "read" });
        return new Promise(() => {});
      },
    });
    now = 1000;
    const shown = (await jobs.list(moduleRef("infeed")))[0];
    expect(shown.pieces).toEqual({ needs: 19e9, has: 16e9, piece: { done: 2, total: 12 } });
    expect(shown.secondsLeft).toBeCloseTo(estimateStep("read", piece, 1)!.secondsLeft);
  });

  const engineerA = { user: "Engineer A", computer: "Computer A" };
  const engineerB = { user: "Engineer B", computer: "Computer B" };

  /** The job.json of a job that `person` runs, with id `id`. */
  async function jobFile(root: string, id: string, person: Person, step: Step) {
    const folder = modulePaths(root, "infeed").revisionCache("rev01").job(id);
    await mkdir(folder, { recursive: true });
    await writeFile(path.join(folder, "job.json"), JSON.stringify({ format: 1, person, kind: "process", startedAt: new Date().toISOString(), step, beat: 3 }));
  }

  it("shows a job another computer runs, and leaves out a job.json of this computer", async () => {
    const root = await tempWorkspace();
    await jobFile(root, "a", engineerA, "shapes");
    await jobFile(root, "b", engineerB, "shapes");
    const jobs = createJobs({ you: engineerB });
    expect(await jobs.list({ root, moduleId: "infeed" })).toEqual([
      expect.objectContaining({ kind: "process", revision: "rev01", state: "running", step: "shapes", elsewhere: engineerA }),
    ]);
  });

  it("looks for other computers' jobs on the disk at most once a second", async () => {
    const root = await tempWorkspace();
    let now = 0;
    const jobs = createJobs({ clock: () => now, you: engineerB });
    const step = async () => (await jobs.list({ root, moduleId: "infeed" }))[0]?.step;
    await jobFile(root, "a", engineerA, "shapes");
    expect(await step()).toBe("shapes");
    await jobFile(root, "a", engineerA, "parts");
    now = 999;
    expect(await step()).toBe("shapes");
    now = 1000;
    expect(await step()).toBe("parts");
  });

  it.each([
    ["keeps", "READ_FAILED", false],
    ["keeps", "NO_PARTS", false],
    ["keeps", "TOO_BIG", false],
    ["runs again", "CRASHED", true],
  ] as const)("when you build again, it %s a %s failure, and runs it again when you ask", async (_, code, again) => {
    const { root, held, revision } = await oneImport();
    // Jobs that run for real end at once: the worker isn't there.
    vi.stubEnv("KINEMATE_WORKER", path.join(root, "no-worker"));
    const jobs = createJobs();
    jobs.add(held, { kind: "process", revision: revision.id, work: async () => ({ state: "failed", code, said: asIs("It failed."), log: [] }) });
    /** The one job of the module, once it has ended. A real job first copies the STEP in and checks it, which can take seconds on Windows. */
    const ended = async () => {
      await expect.poll(async () => (await jobs.list(held)).map((job) => job.state), { timeout: 15_000 }).toEqual(["failed"]);
      return (await jobs.list(held))[0];
    };
    const failed = await ended();

    // Stop building, then start again: Kinemate asks for the newest revision by itself.
    await jobs.cancelModule(held);
    await jobs.start(held, revision.id, "process", { byItself: true });
    expect((await ended()).id === failed.id).toBe(!again);

    // Try again.
    await jobs.start(held, revision.id, "process");
    expect((await ended()).id).not.toBe(failed.id);
  });

  it("clears a failed job when it is asked for again and its result is saved by now", async () => {
    const { held, revision } = await oneImport();
    const jobs = createJobs();
    const scan = controlled();
    jobs.add(held, { kind: "scan", revision: revision.id, work: scan.work });
    scan.finish({ state: "failed", code: "CRASHED", said: asIs("It stopped."), log: [] });
    await expect.poll(async () => (await jobs.list(held)).map((job) => job.state)).toEqual(["failed"]);

    // Another run saved the parts tree meanwhile.
    await publishCache(held, revision.id, "tree", { format: 1, sha256: revision.sha256, recipe: CACHE_RECIPE, scannedAt: new Date().toISOString(), nodes: [] });
    await jobs.start(held, revision.id, "scan");
    expect(await jobs.list(held)).toEqual([]);
  });

  it("forgets a failed job once its module was deleted by hand and another was made in its folder", async () => {
    const { held, revision } = await oneImport();
    vi.stubEnv("KINEMATE_WORKER", path.join(held.root, "no-worker"));
    const made = (createdAt: string) => writeFile(modulePaths(held.root, "infeed").file, JSON.stringify({ format: 1, id: "infeed", name: "Infeed", kind: "module", createdAt, createdBy: held.lock.builder }));
    await made("2026-12-01T10:00:00.000Z");
    const jobs = createJobs();
    await jobs.start(held, revision.id, "scan");
    await expect.poll(async () => (await jobs.list(held)).map((job) => job.state)).toEqual(["failed"]);

    await made("2026-12-02T10:00:00.000Z");
    expect(await jobs.list(held)).toEqual([]);
  });

  it("runs the job again when its saved result can't be read", async () => {
    const { held, revision } = await oneImport();
    const tree = modulePaths(held.root, "infeed").revisionCache(revision.id).tree;
    await mkdir(path.dirname(tree), { recursive: true });
    await writeFile(tree, '{"format":1,"sha256":"00');
    const jobs = createJobs();
    await jobs.start(held, revision.id, "scan");
    expect((await jobs.list(held)).map((job) => job.kind)).toEqual(["scan"]);
    await jobs.stopAll();
  });

  it.each(["parts", "model"] as const)("processes a revision again when its saved %s file can't be read, and not when both files are fine", async (damaged) => {
    const { held, revision } = await oneImport();
    vi.stubEnv("KINEMATE_WORKER", path.join(held.root, "no-worker"));
    const madeFrom = { format: 1 as const, sha256: revision.sha256, recipe: CACHE_RECIPE };
    const model: ModelFile = {
      ...madeFrom,
      madeAt: new Date().toISOString(),
      madeBy: held.lock.builder,
      mode: "whole",
      files: { model: 1, far: 1 },
      counts: { parts: 0, shapes: 0, triangles: 0, farTriangles: 0 },
      seconds: {},
      peakMemory: 0,
      warnings: [],
    };
    await publishCache(held, revision.id, "parts", { ...madeFrom, units: "mm", shapes: {}, parts: [], skipped: [] });
    await publishCache(held, revision.id, "model", model);
    const jobs = createJobs();
    await jobs.start(held, revision.id, "process");
    expect(await jobs.list(held)).toEqual([]);

    await writeFile(modulePaths(held.root, "infeed").revisionCache(revision.id)[damaged], '{"format":1,"sha256":"00');
    await jobs.start(held, revision.id, "process");
    expect((await jobs.list(held)).map((job) => job.kind)).toEqual(["process"]);
    await jobs.stopAll();
  });
});

/** A workspace for one test, with one STEP file imported into its module "infeed" by the builder `held`. */
async function oneImport() {
  const root = await tempWorkspace();
  await mkdir(modulePaths(root, "infeed").source, { recursive: true });
  const held = await takeLock(root, "infeed");
  const { revision } = await importStep(held, { name: "a.step", body: Readable.from([Buffer.from("ISO-10303-21;\nHEADER;\nENDSEC;\n")]) });
  return { root, held, revision };
}

/** A new workspace folder for one test, deleted after it. Imports keep their local copies inside it. */
async function tempWorkspace(): Promise<string> {
  const root = await mkdtemp(path.join(os.tmpdir(), "km-jobs-"));
  vi.stubEnv("KINEMATE_HOME", path.join(root, "home"));
  onTestFinished(async () => {
    vi.unstubAllEnvs();
    await rm(root, { recursive: true, force: true });
  });
  return root;
}
