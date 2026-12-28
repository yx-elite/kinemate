import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { chmodSync, existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { isFile } from "@kinemate/programs";
import { PartsFile } from "@kinemate/schema";
import { type HeldLock, importStep, LockLostError, localPaths, modulePaths, readCache, readRevision, releaseLock, StepChangedError, takeLock } from "@kinemate/workspace";
import { planProcessing } from "./memory.ts";
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { runRevisionJob } from "./revision-job.ts";

let root: string;
let held: HeldLock;
beforeAll(() => {
  process.env.KINEMATE_WORKER = path.join(import.meta.dirname, "..", "test", "stand-in-worker", "stand-in-worker.mjs");
});
afterAll(() => {
  delete process.env.KINEMATE_WORKER;
});
beforeEach(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), "km-scan-"));
  process.env.KINEMATE_HOME = path.join(root, "home");
  await mkdir(modulePaths(root, "infeed").source, { recursive: true });
  held = await takeLock(root, "infeed");
  await importStep(held, stepFile("a.step"));
});

const stepFile = (name: string, comment = "") => ({ name, body: Readable.from([Buffer.from(`ISO-10303-21;\n${comment}HEADER;\nENDSEC;\n`)]) });
afterEach(() => rm(root, { recursive: true, force: true }));

const leftInCache = (revision = "rev01") => readdir(modulePaths(root, "infeed").revisionCache(revision).folder).catch(() => []);
/** The files called `name` anywhere in `folder`. */
const named = async (folder: string, name: string) => (await readdir(folder, { recursive: true })).filter((entry) => path.basename(entry) === name);

test("saves the tree the worker made, and leaves no job folder", async () => {
  await expect(runRevisionJob(held, "rev01", "scan")).resolves.toMatchObject({ state: "done" });
  const tree = await readCache(root, "infeed", "rev01", "tree");
  expect(tree?.nodes.map((node) => node.path)).toEqual(["Stand-in"]);
  expect(await leftInCache()).toEqual(["tree.json"]);
});

test("runs the worker in a folder on this computer's own disk, so nobody can change its request or read its log", async () => {
  await importStep(held, { name: "hangs.step", body: Readable.from([Buffer.from("ISO-10303-21;\nHEADER;\n/* stand-in: hang */\nENDSEC;\n")]) });
  const pids = path.join(root, "pids.json");
  process.env.STAND_IN_PIDS = pids;
  try {
    const cancel = new AbortController();
    const scan = runRevisionJob(held, "rev02", "scan", { signal: cancel.signal });
    await expect.poll(() => isFile(pids)).toBe(true);
    const workspace = modulePaths(root, "infeed").root;
    const local = path.join(root, "home");
    expect([...(await named(workspace, "request.json")), ...(await named(workspace, "worker.log"))]).toEqual([]);
    expect(await named(local, "request.json")).toHaveLength(1);
    // Teammates still see the job, through its job.json alone.
    await expect.poll(() => named(workspace, "job.json")).toHaveLength(1);

    cancel.abort();
    await expect(scan).resolves.toEqual({ state: "cancelled" });
    expect(await named(local, "request.json")).toEqual([]);
    expect(await named(workspace, "job.json")).toEqual([]);
  } finally {
    delete process.env.STAND_IN_PIDS;
  }
});

test("a failed scan saves nothing and leaves no job folder", async () => {
  await importStep(held, stepFile("crash.step", "/* stand-in: crash */\n"));
  await expect(runRevisionJob(held, "rev02", "scan")).resolves.toMatchObject({ state: "failed", code: "CRASHED" });
  expect(await leftInCache("rev02")).toEqual([]);
});

/** This computer's files of rev01, deleted, as on a computer that didn't import it. */
async function noLocalCopy() {
  const local = localPaths((await readRevision(root, "infeed", "rev01"))!.sha256);
  await rm(local.folder, { recursive: true });
  return local;
}

test("a job on a file this computer didn't import copies it from the workspace first", async () => {
  const local = await noLocalCopy();
  await expect(runRevisionJob(held, "rev01", "scan")).resolves.toMatchObject({ state: "done" });
  expect(await readFile(local.step)).toEqual(await readFile(modulePaths(root, "infeed").revision("rev01").model));
});

test.each([
  ["scan", "changed"],
  ["process", "changed"],
  ["process", "missing"],
] as const)("a %s refuses a workspace copy that is %s since the import, and keeps nothing on this computer", async (kind, damage) => {
  const local = await noLocalCopy();
  const model = modulePaths(root, "infeed").revision("rev01").model;
  if (damage === "missing") await rm(model);
  else await writeFile(model, "ISO-10303-21;\n/* changed by someone */\nHEADER;\nENDSEC;\n");
  await expect(runRevisionJob(held, "rev01", kind)).rejects.toBeInstanceOf(StepChangedError);
  expect([existsSync(local.step), existsSync(local.reopen)]).toEqual([false, false]);
  expect(await leftInCache()).toEqual([]);
});

test("process saves the part list and the packed 3D files, and leaves no job folder", async () => {
  await expect(runRevisionJob(held, "rev01", "process")).resolves.toMatchObject({ state: "done" });
  const parts = await readCache(root, "infeed", "rev01", "parts");
  expect(parts?.parts.map((part) => part.path)).toEqual(["Stand-in"]);
  const model = await readCache(root, "infeed", "rev01", "model");
  expect(model).toMatchObject({ mode: "whole", counts: { parts: 1, shapes: 1, triangles: 12 }, warnings: [] });
  expect(Object.keys(model?.seconds ?? {})).toEqual(expect.arrayContaining(["read", "model", "far"]));
  expect(await leftInCache()).toEqual(["model", "parts.json"]);
  expect((await readdir(modulePaths(root, "infeed").revisionCache("rev01").modelFolder)).sort()).toEqual(["model-far.glb", "model.glb", "model.json"]);
});

test("a saved model is done, also when the job's folders can't be deleted", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const stuck: string[] = [];
  const job = runRevisionJob(held, "rev01", "process", {
    onMessage: (message) => {
      if (message.type !== "step" || message.step !== "far") return;
      // A folder that can't be changed stands for a file that a virus scanner has open on Windows.
      for (const jobs of [modulePaths(root, "infeed").revisionCache("rev01").folder, path.join(root, "home", "cache", "jobs")]) {
        const folder = path.join(jobs, readdirSync(jobs).find((name) => /^\.?job-/.test(name))!, "open");
        mkdirSync(folder);
        writeFileSync(path.join(folder, "file"), "");
        chmodSync(folder, 0o500);
        stuck.push(folder);
      }
    },
  });
  try {
    await expect(job).resolves.toMatchObject({ state: "done" });
    expect(await readCache(root, "infeed", "rev01", "model")).not.toBeNull();
    expect(stuck).toHaveLength(2);
  } finally {
    for (const folder of stuck.filter(existsSync)) chmodSync(folder, 0o700);
    log.mockRestore();
  }
});

test("model.json names whoever processed the file as the lock names them, with the name and face they chose", async () => {
  await releaseLock(held);
  const builder = { user: "ana", computer: "ENG-PC-07", name: "Ana Lim", picture: { seed: "a1b2c3d4", colour: 3 } };
  held = await takeLock(root, "infeed", builder);
  await expect(runRevisionJob(held, "rev01", "process")).resolves.toMatchObject({ state: "done" });
  expect((await readCache(root, "infeed", "rev01", "model"))?.madeBy).toEqual(builder);
});

test.each([
  ["scan", "tree"],
  ["process", "parts"],
] as const)("someone takes over while the worker runs the %s: the old job saves nothing", async (kind, cache) => {
  // The worker holds after its first step, until the test lets it go on, so the lock goes while it runs.
  await importStep(held, { name: "holds.step", body: Readable.from([Buffer.from("ISO-10303-21;\nHEADER;\n/* stand-in: hold */\nENDSEC;\n")]) });
  const go = path.join(root, "go");
  process.env.STAND_IN_GO = go;
  try {
    let working = () => {};
    const started = new Promise<void>((resolve) => (working = resolve));
    const failed = expect(runRevisionJob(held, "rev02", kind, { onMessage: () => working() })).rejects.toBeInstanceOf(LockLostError);
    await started;
    await releaseLock(held);
    await writeFile(go, "");
    await failed;
  } finally {
    delete process.env.STAND_IN_GO;
  }
  expect(await readCache(root, "infeed", "rev02", cache)).toBeNull();
  expect(await readCache(root, "infeed", "rev02", "model")).toBeNull();
  expect(await leftInCache("rev02")).toEqual([]);
});

test("a file too big for this computer's memory is read piece by piece and joined into one model, without waiting for the parts tree", async () => {
  await inPieces(async () => {
    expect(planProcessing(100).mode).toBe("pieces");
    const pieces: unknown[] = [];
    const job = runRevisionJob(held, "rev01", "process", { onMessage: (message) => ["plan", "piece"].includes(message.type) && pieces.push(message) });
    await expect(job).resolves.toMatchObject({ state: "done" });
    // First what it decided and why, so the card can say so, then each piece as it starts.
    expect(pieces).toEqual([
      { type: "plan", ...planProcessing((await readRevision(root, "infeed", "rev01"))!.bytes) },
      { type: "piece", done: 0, total: 2, bytes: 100 },
      { type: "piece", done: 1, total: 2, bytes: 100 },
    ]);
    // In the order of the cut job's tree, each shape named by its design there.
    const parts = await readCache(root, "infeed", "rev01", "parts");
    expect(parts?.parts.map((part) => [part.path, part.shape])).toEqual([
      ["Stand-in/Piece 1", "#2"],
      ["Stand-in/Piece 2", "#3"],
    ]);
    const model = await readCache(root, "infeed", "rev01", "model");
    expect(model).toMatchObject({ mode: "pieces", counts: { parts: 2, triangles: 24 } });
    expect(Object.keys(model?.seconds ?? {})).toEqual(expect.arrayContaining(["cut", "read", "model", "far"]));
    expect(await leftInCache()).toEqual(["model", "parts.json"]);
    const sha256 = (await readRevision(root, "infeed", "rev01"))!.sha256;
    const local = await readdir(localPaths(sha256).pieces);
    expect(local.filter((name) => name.endsWith(".xbf"))).toHaveLength(2);
    // Each piece's scratch files went with the job's folder.
    expect(await named(path.join(root, "home"), "raw.glb")).toEqual([]);
  });
});

test("a piece with no solid part is left out, and the rest of the file still becomes the model", async () => {
  await inPieces(async () => {
    await importStep(held, stepFile("b.step", "/* stand-in: onesurface */\n"));
    await expect(runRevisionJob(held, "rev02", "process")).resolves.toMatchObject({ state: "done" });
    const parts = await readCache(root, "infeed", "rev02", "parts");
    expect(parts?.parts.map((part) => part.path)).toEqual(["Stand-in/Piece 1"]);
    expect(parts?.skipped).toEqual([{ path: "Stand-in/Piece 2", why: "no-volume" }]);
    const model = await readCache(root, "infeed", "rev02", "model");
    expect(model).toMatchObject({ mode: "pieces", counts: { parts: 1, triangles: 12 }, warnings: [{ code: "NO_SOLID", paths: ["Stand-in/Piece 2"] }] });
  });
});

test("a file whose pieces all have no solid part fails like one read whole, and saves nothing", async () => {
  await inPieces(async () => {
    await importStep(held, stepFile("b.step", "/* stand-in: allsurfaces */\n"));
    await expect(runRevisionJob(held, "rev02", "process")).resolves.toMatchObject({ state: "failed", code: "NO_SOLIDS" });
    expect(await leftInCache("rev02")).toEqual([]);
  });
});

/** Runs `work` on a pretend computer so small that every file is read piece by piece. */
async function inPieces(work: () => Promise<void>): Promise<void> {
  process.env.KINEMATE_MEMORY_GB = "0.5";
  try {
    await work();
  } finally {
    delete process.env.KINEMATE_MEMORY_GB;
  }
}

/** The steps of the revision's last process job, from its model.json. Its cache is deleted, so it can run again. */
async function processSteps(revisionId: string): Promise<string[]> {
  await expect(runRevisionJob(held, revisionId, "process")).resolves.toMatchObject({ state: "done" });
  const steps = Object.keys((await readCache(root, "infeed", revisionId, "model"))?.seconds ?? {});
  await rm(modulePaths(root, "infeed").revisionCache(revisionId).folder, { recursive: true });
  return steps;
}

const reopenCopy = async (revisionId: string) => localPaths((await readRevision(root, "infeed", revisionId))!.sha256).reopen;

test("process saves a reopen copy, and the next process of the same file opens it instead of building shapes", async () => {
  expect(await processSteps("rev01")).toContain("shapes");
  expect(existsSync(await reopenCopy("rev01"))).toBe(true);
  expect(await processSteps("rev01")).not.toContain("shapes");
});

test("another file never opens this file's reopen copy", async () => {
  await processSteps("rev01");
  await importStep(held, stepFile("b.step", "/* another file */\n"));
  expect(await reopenCopy("rev02")).not.toBe(await reopenCopy("rev01"));
  expect(await processSteps("rev02")).toContain("shapes");
});

test("processing deletes a half-saved reopen copy that a cancelled job left", async () => {
  // Cancel stops the worker at once, so it can't delete what it was saving.
  const left = path.join(path.dirname(await reopenCopy("rev01")), ".saving-0123456789abcdef.xbf");
  await writeFile(left, "half a copy");
  await processSteps("rev01");
  expect(existsSync(left)).toBe(false);
  expect(existsSync(await reopenCopy("rev01"))).toBe(true);
});

test("processing deletes what a cancelled piece by piece job left: the cut's index, a cut-out and a piece's reopen copy", async () => {
  const { pieces } = localPaths((await readRevision(root, "infeed", "rev01"))!.sha256);
  const [index, ...files] = [".index-0123abcd", ".cutting-0123abcd.step", ".saving-0123abcd.xbf"].map((name) => path.join(pieces, name));
  await mkdir(path.join(index, "lookup.bin"), { recursive: true });
  for (const file of files) await writeFile(file, "half written");
  await processSteps("rev01");
  expect([index, ...files].filter((left) => existsSync(left))).toEqual([]);
});

/** Imports a STEP file that tells the stand-in how to behave, with a damaged reopen copy. Gives the copy. */
async function withDamagedCopy(mode: string): Promise<string> {
  await importStep(held, stepFile(`${mode}.step`, `/* stand-in: ${mode} */\n`));
  const copy = await reopenCopy("rev02");
  await mkdir(path.dirname(copy), { recursive: true });
  await writeFile(copy, "a damaged copy");
  return copy;
}

test("a process job that crashes on the reopen copy deletes it and reads the STEP once more", async () => {
  const copy = await withDamagedCopy("copycrash");
  expect(await processSteps("rev02")).toContain("shapes");
  expect(await readFile(copy, "utf8")).toBe("stand-in reopen copy");
});

test("a process job that crashes on the STEP as well fails, and keeps no reopen copy", async () => {
  const copy = await withDamagedCopy("crash");
  await expect(runRevisionJob(held, "rev02", "process")).resolves.toMatchObject({ state: "failed", code: "CRASHED" });
  expect(existsSync(copy)).toBe(false);
});

test("whole processing skips duplicate PartsFile parsing on publish, while piece-by-piece still validates the joined list", async () => {
  const spy = vi.spyOn(PartsFile, "safeParse");
  try {
    await expect(runRevisionJob(held, "rev01", "process")).resolves.toMatchObject({ state: "done" });
    // Whole read: parsed once when reading worker's parts.json, never a second time in publishCache.
    expect(spy).toHaveBeenCalledTimes(1);

    spy.mockClear();
    await rm(modulePaths(root, "infeed").revisionCache("rev01").folder, { recursive: true });
    await inPieces(async () => {
      await expect(runRevisionJob(held, "rev01", "process")).resolves.toMatchObject({ state: "done" });
    });
    // Piece-by-piece: 2 pieces parsed on read + 1 full validation of the joined list in publishCache.
    expect(spy).toHaveBeenCalledTimes(3);
  } finally {
    spy.mockRestore();
  }
});
