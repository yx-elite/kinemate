import { mkdir, mkdtemp, readdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { type HeldLock, importStep, LockLostError, modulePaths, readCache, releaseLock, takeLock } from "@kinemate/workspace";
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from "vitest";
import { scanRevision } from "./scan-revision.ts";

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
  await importStep(held, { name: "a.step", body: Readable.from([Buffer.from("ISO-10303-21;\nHEADER;\nENDSEC;\n")]) });
});
afterEach(() => rm(root, { recursive: true, force: true }));

const leftInCache = () => readdir(modulePaths(root, "infeed").revisionCache("rev01").folder);

test("saves the tree the worker made, and leaves no job folder", async () => {
  await expect(scanRevision(held, "rev01")).resolves.toMatchObject({ state: "done" });
  const tree = await readCache(root, "infeed", "rev01", "tree");
  expect(tree?.nodes.map((node) => node.path)).toEqual(["Stand-in"]);
  expect(await leftInCache()).toEqual(["tree.json"]);
});

test("saves nothing when someone took over", async () => {
  const scan = scanRevision(held, "rev01");
  await releaseLock(held);
  await expect(scan).rejects.toBeInstanceOf(LockLostError);
  expect(await readCache(root, "infeed", "rev01", "tree")).toBeNull();
});

test("a failed scan saves nothing and leaves no job folder", async () => {
  await rm(modulePaths(root, "infeed").revision("rev01").model);
  await rm(path.join(root, "home"), { recursive: true });
  await expect(scanRevision(held, "rev01")).resolves.toMatchObject({ state: "failed", code: "CRASHED" });
  expect(await leftInCache()).toEqual([]);
});
