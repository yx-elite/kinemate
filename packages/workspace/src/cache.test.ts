import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { CACHE_RECIPE, type TreeFile } from "@kinemate/schema";
import { beforeEach, describe, expect, it } from "vitest";
import { publishCache, readCache } from "./cache.ts";
import { LockLostError } from "./errors.ts";
import { makeLocalJobFolder, removeLocalJobFolders } from "./local-jobs.ts";
import { type HeldLock } from "./lock/lock.ts";
import { releaseLock, takeLock } from "./lock/take-lock.ts";
import { localCacheFolder, modulePaths } from "./paths.ts";
import { importStep } from "./revisions.ts";
import { stepText, tempFolder, tree, useTempHome } from "./test-helpers.ts";

useTempHome();

let root: string;
let held: HeldLock;
let sha256: string;

beforeEach(async () => {
  root = await tempFolder("cache");
  await mkdir(modulePaths(root, "infeed").source, { recursive: true });
  held = await takeLock(root, "infeed");
  ({ sha256 } = (await importStep(held, { name: "a.step", body: Readable.from([stepText("a")]) })).revision);
});

const treeFile = (from: string): TreeFile => ({
  format: 1,
  sha256: from,
  recipe: CACHE_RECIPE,
  scannedAt: new Date().toISOString(),
  nodes: [{ path: "Top", name: "Top", parent: null, design: "#1", kind: "part" }],
});

describe("readCache", () => {
  it("reads a tree made from the revision's STEP file", async () => {
    await publishCache(held, "rev01", "tree", treeFile(sha256));
    const tree = await readCache(root, "infeed", "rev01", "tree");
    expect(tree?.nodes).toEqual(treeFile(sha256).nodes);
  });

  it("is null when the tree is missing", async () => {
    expect(await readCache(root, "infeed", "rev01", "tree")).toBeNull();
  });

  it("ignores a tree made from another STEP file", async () => {
    await publishCache(held, "rev01", "tree", treeFile("f".repeat(64)));
    expect(await readCache(root, "infeed", "rev01", "tree")).toBeNull();
  });

  it("ignores a tree that says another recipe made it", async () => {
    const file = modulePaths(root, "infeed").revisionCache("rev01").tree;
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, JSON.stringify({ ...treeFile(sha256), recipe: CACHE_RECIPE + 1 }));
    expect(await readCache(root, "infeed", "rev01", "tree")).toBeNull();
  });
});

describe("publishCache", () => {
  it("saves nothing once you are no longer the builder", async () => {
    await releaseLock(held);
    await expect(publishCache(held, "rev01", "tree", treeFile(sha256))).rejects.toThrow(LockLostError);
    expect(await readCache(root, "infeed", "rev01", "tree")).toBeNull();
  });
});

describe("local job folders", () => {
  it("live on this computer's own disk, one each, and the helper's next start deletes the ones a crash left", async () => {
    const [first, second] = await Promise.all([makeLocalJobFolder(), makeLocalJobFolder()]);
    expect(first).not.toBe(second);
    expect(path.relative(localCacheFolder(), first)).not.toMatch(/^\.\./);
    await writeFile(path.join(first, "request.json"), "{}");

    await removeLocalJobFolders();
    expect(await tree(localCacheFolder())).not.toContain("jobs/");
    // The next job still gets its folder.
    await expect(makeLocalJobFolder()).resolves.toBeTruthy();
  });
});
