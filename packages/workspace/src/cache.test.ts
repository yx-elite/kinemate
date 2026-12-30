import { mkdir, readdir, readFile, stat, utimes, writeFile } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { CACHE_RECIPE, type TreeFile } from "@kinemate/schema";
import { beforeEach, describe, expect, it } from "vitest";
import { openModelFile, publishCache, publishModel, readCache, readCacheText, readPartCounts } from "./cache.ts";
import { deleteModule } from "./delete.ts";
import { LockLostError, NewerFormatError } from "./errors.ts";
import { makeLocalJobFolder, removeLocalJobFolders } from "./local-jobs.ts";
import { type HeldLock } from "./lock/lock.ts";
import { releaseLock, takeLock } from "./lock/take-lock.ts";
import { localCacheFolder, localJobsFolder, modulePaths } from "./paths.ts";
import { importStep } from "./revisions.ts";
import { finishedModel, leftByCrash, partsFile, stepText, tempFolder, tree, useTempHome } from "./test-helpers.ts";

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

  // A cache file only repeats what the STEP file holds. One that can't be read must be made again
  // like a missing one, or its revision could never be scanned or processed again.
  it.each([
    ["cut short", (whole: string) => whole.slice(0, 40)],
    ["of another shape", (whole: string) => JSON.stringify({ ...JSON.parse(whole), nodes: undefined })],
  ])("counts a tree that is %s as missing, so the next scan replaces it", async (_, damage) => {
    const file = modulePaths(root, "infeed").revisionCache("rev01").tree;
    await publishCache(held, "rev01", "tree", treeFile(sha256));
    await writeFile(file, damage(await readFile(file, "utf8")));
    expect(await readCache(root, "infeed", "rev01", "tree")).toBeNull();

    await publishCache(held, "rev01", "tree", treeFile(sha256));
    expect((await readCache(root, "infeed", "rev01", "tree"))?.nodes).toHaveLength(1);
  });

  it("still fails on a tree a newer Kinemate wrote, so nothing writes over it", async () => {
    const file = modulePaths(root, "infeed").revisionCache("rev01").tree;
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, JSON.stringify({ ...treeFile(sha256), format: 2 }));
    await expect(readCache(root, "infeed", "rev01", "tree")).rejects.toThrow(NewerFormatError);
  });
});

describe("publishCache", () => {
  it("saves nothing once you are no longer the builder", async () => {
    await releaseLock(held);
    await expect(publishCache(held, "rev01", "tree", treeFile(sha256))).rejects.toThrow(LockLostError);
    expect(await readCache(root, "infeed", "rev01", "tree")).toBeNull();
  });

  it("leaves nothing when the module was deleted meanwhile, so no broken module comes back", async () => {
    await deleteModule(held);
    await expect(publishCache(held, "rev01", "tree", treeFile(sha256))).rejects.toThrow(LockLostError);
    expect(await tree(path.join(root, "modules"))).toEqual([]);
  });

  it("writes the file on one line, without spaces", async () => {
    await publishCache(held, "rev01", "tree", treeFile(sha256));
    const text = await readFile(modulePaths(root, "infeed").revisionCache("rev01").tree, "utf8");
    expect(text).toBe(`${JSON.stringify(JSON.parse(text))}\n`);
  });
});

describe("readPartCounts", () => {
  it("counts the parts the part list places and leaves out, and measures the machine, once it is made", async () => {
    expect(await readPartCounts(root, "infeed", "rev01")).toBeNull();
    await publishCache(held, "rev01", "parts", partsFile(sha256, 2));
    expect(await readPartCounts(root, "infeed", "rev01")).toEqual({ placed: 2, skipped: 1, size: [110, 10, 10] });
    await publishCache(held, "rev01", "parts", partsFile(sha256, 3));
    expect(await readPartCounts(root, "infeed", "rev01")).toEqual({ placed: 3, skipped: 1, size: [210, 10, 10] });
  });

  it("gives no size when the part list places nothing", async () => {
    await publishCache(held, "rev01", "parts", partsFile(sha256, 0));
    expect(await readPartCounts(root, "infeed", "rev01")).toEqual({ placed: 0, skipped: 1, size: null });
  });

  it("leaves a damaged part out of the size, whose box runs off for metres", async () => {
    const list = partsFile(sha256, 2);
    const [fuse] = list.parts;
    const box: typeof fuse.box = [
      [-100_000, 0, 0],
      [100_000, 10, 10],
    ];
    list.shapes.s2 = { ...list.shapes.s1, name: "Fuse", box };
    list.parts.push({ ...fuse, path: "Top/Fuse:1", shape: "s2", box });
    await publishCache(held, "rev01", "parts", list);
    expect(await readPartCounts(root, "infeed", "rev01")).toEqual({ placed: 3, skipped: 1, size: [110, 10, 10] });
  });

  it("reads the part list again only once its file changed", async () => {
    const file = modulePaths(root, "infeed").revisionCache("rev01").parts;
    const then = new Date("2026-12-01T09:00:00Z");
    await publishCache(held, "rev01", "parts", partsFile(sha256, 2));
    await utimes(file, then, then);
    expect(await readPartCounts(root, "infeed", "rev01")).toEqual({ placed: 2, skipped: 1, size: [110, 10, 10] });

    // The same size and time, but no longer JSON: reading it again would fail.
    await writeFile(file, " ".repeat((await stat(file)).size));
    await utimes(file, then, then);
    expect(await readPartCounts(root, "infeed", "rev01")).toEqual({ placed: 2, skipped: 1, size: [110, 10, 10] });
  });
});

describe("readCache LRU and checked publish", () => {
  it("caches frozen parts and tree entries by file stamp, returns raw cached tree text, and never caches model.json", async () => {
    const firstTree = treeFile(sha256);
    await publishCache(held, "rev01", "tree", firstTree, { checked: true });
    const cachedTree1 = await readCache(root, "infeed", "rev01", "tree");
    const cachedTree2 = await readCache(root, "infeed", "rev01", "tree");
    expect(cachedTree1).toBe(cachedTree2);
    expect(Object.isFrozen(cachedTree1)).toBe(true);
    expect(await readCacheText(root, "infeed", "rev01", "tree")).toBe(await readFile(modulePaths(root, "infeed").revisionCache("rev01").tree, "utf8"));

    // Updating the file invalidates the cache immediately.
    const nextTree = { ...firstTree, nodes: [{ ...firstTree.nodes[0], name: "TopRenamed" }] };
    await publishCache(held, "rev01", "tree", nextTree, { checked: true });
    const refreshedTree = await readCache(root, "infeed", "rev01", "tree");
    expect(refreshedTree).not.toBe(cachedTree1);
    expect(refreshedTree?.nodes[0].name).toBe("TopRenamed");

    await publishCache(held, "rev01", "parts", partsFile(sha256, 2), { checked: true });
    const parts1 = await readCache(root, "infeed", "rev01", "parts");
    const parts2 = await readCache(root, "infeed", "rev01", "parts");
    expect(parts1).toBe(parts2);
    expect(Object.isFrozen(parts1)).toBe(true);

    // model.json is intentionally never cached so openModelFile always sees fresh bytes.
    await publishModel(held, "rev01", await finishedModel(sha256));
    const model1 = await readCache(root, "infeed", "rev01", "model");
    const model2 = await readCache(root, "infeed", "rev01", "model");
    expect(model1).toEqual(model2);
    expect(model1).not.toBe(model2);

    // checked: true still refuses writes after takeover.
    await releaseLock(held);
    await takeLock(root, "infeed", { user: "Other", computer: "B" });
    await expect(publishCache(held, "rev01", "tree", nextTree, { checked: true })).rejects.toBeInstanceOf(LockLostError);
  });
});

describe("publishModel", () => {
  /** A model folder Kinemate can't use counts as missing, and the next finished model takes its place. */
  async function isReplaced(): Promise<void> {
    expect(await readCache(root, "infeed", "rev01", "model")).toBeNull();
    expect(await publishModel(held, "rev01", await finishedModel(sha256))).toBe(true);
    expect(await readCache(root, "infeed", "rev01", "model")).toMatchObject({ sha256 });
  }

  it("replaces a model folder that doesn't match the revision, such as one copied by hand, so processing never repeats for good", async () => {
    const stale = modulePaths(root, "infeed").revisionCache("rev01").modelFolder;
    await publishModel(held, "rev01", await finishedModel("f".repeat(64)));
    await isReplaced();
    expect((await readdir(stale)).sort()).toEqual(["model-far.glb", "model.glb", "model.json"]);
  });

  it("replaces a model folder whose model.json can't be read", async () => {
    const folder = modulePaths(root, "infeed").revisionCache("rev01").modelFolder;
    await publishModel(held, "rev01", await finishedModel(sha256));
    await writeFile(path.join(folder, "model.json"), "{");
    await isReplaced();
  });

  it("keeps a model that matches the revision, when another job published it first", async () => {
    expect(await publishModel(held, "rev01", await finishedModel(sha256))).toBe(true);
    const first = await readCache(root, "infeed", "rev01", "model");
    expect(await publishModel(held, "rev01", await finishedModel(sha256))).toBe(false);
    expect(await readCache(root, "infeed", "rev01", "model")).toEqual(first);
  });

  it("names a 3D file by when its model was made only while model.json surely describes its bytes", async () => {
    await publishModel(held, "rev01", await finishedModel(sha256));
    const made = (await readCache(root, "infeed", "rev01", "model"))!.madeAt;
    const opened = await openModelFile(root, "infeed", "rev01", "model.glb");
    expect(opened).toMatchObject({ bytes: 1, madeAt: made });
    expect(await new Response(opened!.stream).text()).toBe("g");

    // Bytes that don't match model.json, such as a file changed under it: the browser must not keep them for good.
    await writeFile(path.join(modulePaths(root, "infeed").revisionCache("rev01").modelFolder, "model.glb"), "gg");
    const changed = await openModelFile(root, "infeed", "rev01", "model.glb");
    expect(changed).toMatchObject({ bytes: 2, madeAt: null });
    await changed!.stream.cancel();
  });
});

describe("local job folders", () => {
  it("live on this computer's own disk, one each, and the helper's next start deletes the ones a crash left", async () => {
    const [first, second] = await Promise.all([makeLocalJobFolder(), makeLocalJobFolder()]);
    expect(first).not.toBe(second);
    expect(path.relative(localCacheFolder(), first)).not.toMatch(/^\.\./);
    await writeFile(path.join(first, "request.json"), "{}");
    await Promise.all([first, second].map(leftByCrash));

    await removeLocalJobFolders();
    expect((await readdir(localJobsFolder())).sort()).toEqual([first, second].map((folder) => path.basename(folder)).sort());
    // The next job still gets its folder.
    await expect(makeLocalJobFolder()).resolves.toBeTruthy();
  });
});
