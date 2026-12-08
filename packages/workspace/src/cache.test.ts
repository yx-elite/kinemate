import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { CACHE_RECIPE, type TreeFile } from "@kinemate/schema";
import { beforeEach, describe, expect, it } from "vitest";
import { makeJobFolder, publishCache, readCache, removeJobFolder } from "./cache.ts";
import { LockLostError } from "./errors.ts";
import { type HeldLock } from "./lock/lock.ts";
import { releaseLock, takeLock } from "./lock/take-lock.ts";
import { modulePaths } from "./paths.ts";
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

describe("job folders", () => {
  it("live in the recipe folder, start with a dot, and go away after the job", async () => {
    const folder = await makeJobFolder(held, "rev01");
    const cache = modulePaths(root, "infeed").cache;
    expect(await tree(cache)).toEqual(["rev01/", `rev01/r${CACHE_RECIPE}/`, `rev01/r${CACHE_RECIPE}/${path.basename(folder)}/`]);
    expect(path.basename(folder)).toMatch(/^\.job-/);
    await removeJobFolder(folder);
    expect(await tree(cache)).toEqual(["rev01/", `rev01/r${CACHE_RECIPE}/`]);
  });
});
