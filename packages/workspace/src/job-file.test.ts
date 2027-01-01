import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { CACHE_RECIPE, JobFile } from "@kinemate/schema";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// A folder that can't be deleted, such as one with a file open on another computer, for as many tries as `times` says.
const disk = vi.hoisted(() => ({ stuck: "", code: "EBUSY", times: Infinity }));
vi.mock("node:fs/promises", async (original) => {
  const real = await original<typeof import("node:fs/promises")>();
  return {
    ...real,
    rm: async (...args: Parameters<typeof real.rm>) => {
      if (disk.stuck && String(args[0]).endsWith(disk.stuck) && disk.times-- > 0) throw Object.assign(new Error("stuck"), { code: disk.code });
      return real.rm(...args);
    },
  };
});
afterEach(() => {
  Object.assign(disk, { stuck: "", code: "EBUSY", times: Infinity });
});
import { makeJobFolder } from "./cache.ts";
import { exists } from "./fs/exists.ts";
import { startJobBeat, watchJobs } from "./job-file.ts";
import { cleanLeftovers } from "./leftovers.ts";
import { type HeldLock } from "./lock/lock.ts";
import { takeLock, takeOver } from "./lock/take-lock.ts";
import { modulePaths } from "./paths.ts";
import { tempFolder, tree } from "./test-helpers.ts";

const TWO_MINUTES = 120_000;

let root: string;
let held: HeldLock;
beforeEach(async () => {
  root = await tempFolder("jobs");
  await mkdir(modulePaths(root, "infeed").root, { recursive: true });
  held = await takeLock(root, "infeed");
});

const readJob = async (folder: string) => JobFile.parse(JSON.parse(await readFile(path.join(folder, "job.json"), "utf8")));

describe("startJobBeat", () => {
  it("writes who runs the job and its step, and raises the beat until it stops", async () => {
    const folder = await makeJobFolder(held, "rev01");
    const beat = startJobBeat(held, folder, "process", 5);
    beat.step("read");
    // Waits for the beats themselves, not a fixed time, so a busy computer can't fail it.
    await expect.poll(async () => (await readJob(folder).catch(() => undefined))?.beat ?? 0, { timeout: 4_000 }).toBeGreaterThan(1);
    await beat.stop();
    const job = await readJob(folder);
    expect(job).toMatchObject({ person: held.lock.builder, kind: "process", step: "read" });
    expect(job.beat).toBeGreaterThan(1);
    await sleep(20);
    expect((await readJob(folder)).beat).toBe(job.beat);
  });

  /** A job beating every 20 ms, once its job.json is written. Any faster, and a slow Windows computer has lock.json open nearly all the time, so nobody can take over. */
  async function beating() {
    const folder = await makeJobFolder(held, "rev01");
    const beat = startJobBeat(held, folder, "process", 20);
    await expect.poll(() => exists(path.join(folder, "job.json")), { timeout: 4_000 }).toBe(true);
    return { folder, beat };
  }
  const takenOver = () => takeOver(root, "infeed", { kind: "theirs-stale", lock: held.lock, claim: 0 });

  it("stops beating once someone took over, so the old job never looks alive", async () => {
    const { folder, beat } = await beating();
    await takenOver();
    // A beat already on its way may still land, late on a slow disk. So it waits until the beat stands still.
    const raised = async () => {
      const last = (await readJob(folder)).beat;
      await sleep(200);
      return (await readJob(folder)).beat - last;
    };
    await expect.poll(raised, { timeout: 4_000 }).toBe(0);
    await beat.stop();
  });

  it("never makes the job folder again once the builder who took over deleted it", async () => {
    const { folder, beat } = await beating();
    await cleanLeftovers(await takenOver());
    beat.step("shapes");
    await sleep(80);
    await beat.stop();
    expect(await exists(folder)).toBe(false);
  });
});

describe("watchJobs", () => {
  /** A job.json as another computer writes it, with its own clock's `startedAt`. */
  async function otherJob(beat: number, startedAt = new Date()) {
    const folder = modulePaths(root, "infeed").revisionCache("rev01").job("other");
    await mkdir(folder, { recursive: true });
    const job: JobFile = { format: 1, person: { user: "Engineer A", computer: "Computer A" }, kind: "process", startedAt: startedAt.toISOString(), step: "shapes", beat };
    await writeFile(path.join(folder, "job.json"), JSON.stringify(job));
  }

  it("says a job stopped once its beat stood still for two minutes, and not before", async () => {
    let now = 0;
    const watch = watchJobs(root, "infeed", { clock: () => now });
    await otherJob(1);
    expect(await watch.check()).toEqual([{ id: "rev01/.job-other", revision: "rev01", job: expect.objectContaining({ step: "shapes" }), stopped: false }]);
    now = TWO_MINUTES - 1;
    expect((await watch.check())[0].stopped).toBe(false);
    now = TWO_MINUTES;
    expect((await watch.check())[0].stopped).toBe(true);
    await otherJob(2);
    expect((await watch.check())[0].stopped).toBe(false);
  });

  it("never looks at the other computer's clock", async () => {
    let now = 0;
    const watch = watchJobs(root, "infeed", { clock: () => now });
    await otherJob(1, new Date(Date.now() + 5 * 60_000));
    expect((await watch.check())[0].stopped).toBe(false);
    now = TWO_MINUTES - 1;
    expect((await watch.check())[0].stopped).toBe(false);
  });
});

describe("cleanLeftovers in the cache", () => {
  /** A revision's cache with a result, a job folder, a half-published folder, and an older and a newer recipe. Gives the revision's folder. */
  async function leftovers(): Promise<string> {
    const cache = modulePaths(root, "infeed").revisionCache("rev01");
    await makeJobFolder(held, "rev01");
    await mkdir(path.join(cache.folder, ".publishing-x"));
    await writeFile(cache.tree, "{}");
    const revision = path.dirname(cache.folder);
    for (const recipe of [CACHE_RECIPE - 1, CACHE_RECIPE + 1]) await mkdir(path.join(revision, `r${recipe}`, ".job-x"), { recursive: true });
    return revision;
  }

  it("deletes job folders, half-published folders and older recipes, and keeps results and newer recipes", async () => {
    const revision = await leftovers();
    await cleanLeftovers(held);
    expect(await tree(revision)).toEqual([`r${CACHE_RECIPE}/`, `r${CACHE_RECIPE}/tree.json`, `r${CACHE_RECIPE + 1}/`, `r${CACHE_RECIPE + 1}/.job-x/`]);
  });

  it("tries again when a folder isn't empty for a moment, as while another program lets go of a file in it", async () => {
    const revision = await leftovers();
    Object.assign(disk, { stuck: ".publishing-x", code: "ENOTEMPTY", times: 2 });
    await cleanLeftovers(held);
    expect(disk.times).toBe(-1);
    expect(await tree(revision)).not.toContain(`r${CACHE_RECIPE}/.publishing-x/`);
  });

  it("deletes the others when one can't be deleted, then says so", async () => {
    const revision = await leftovers();
    disk.stuck = `r${CACHE_RECIPE - 1}`;
    await expect(cleanLeftovers(held)).rejects.toMatchObject({ code: "FILE_BUSY" });
    expect(await tree(revision)).toEqual([
      `r${CACHE_RECIPE - 1}/`,
      `r${CACHE_RECIPE - 1}/.job-x/`,
      `r${CACHE_RECIPE}/`,
      `r${CACHE_RECIPE}/tree.json`,
      `r${CACHE_RECIPE + 1}/`,
      `r${CACHE_RECIPE + 1}/.job-x/`,
    ]);
  });
});
