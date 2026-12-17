import { mkdir, readdir, readFile, stat, utimes, writeFile } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { CACHE_RECIPE, type ModelFile, type PartsFile, type Shape, type TreeFile } from "@kinemate/schema";
import { beforeEach, describe, expect, it } from "vitest";
import { openModelFile, publishCache, publishModel, readCache, readPartCounts } from "./cache.ts";
import { LockLostError, NewerFormatError } from "./errors.ts";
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

  it("writes the file on one line, without spaces", async () => {
    await publishCache(held, "rev01", "tree", treeFile(sha256));
    const text = await readFile(modulePaths(root, "infeed").revisionCache("rev01").tree, "utf8");
    expect(text).toBe(`${JSON.stringify(JSON.parse(text))}\n`);
  });
});

const partsFile = (placed: number): PartsFile => {
  const box: Shape["box"] = [
    [0, 0, 0],
    [10, 10, 10],
  ];
  return {
    format: 1,
    sha256,
    recipe: CACHE_RECIPE,
    units: "mm",
    shapes: { s1: { name: "Box", volume: 1000, area: 600, moments: [1, 1, 1], box, triangles: 0, colour: null, fastener: null } },
    // Each copy sits 100 mm further along X, so two copies are 110 mm long together.
    parts: Array.from({ length: placed }, (_, index) => ({
      path: `Top/Box:${index + 1}`,
      shape: "s1",
      transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 100 * index, 0, 0, 1],
      box: [
        [100 * index, 0, 0],
        [100 * index + 10, 10, 10],
      ],
      center: [100 * index + 5, 5, 5],
    })),
    skipped: [{ path: "Top/Sketch:1", why: "no-volume" }],
  };
};

describe("readPartCounts", () => {
  it("counts the parts the part list places and leaves out, and measures the machine, once it is made", async () => {
    expect(await readPartCounts(root, "infeed", "rev01")).toBeNull();
    await publishCache(held, "rev01", "parts", partsFile(2));
    expect(await readPartCounts(root, "infeed", "rev01")).toEqual({ placed: 2, skipped: 1, size: [110, 10, 10] });
    await publishCache(held, "rev01", "parts", partsFile(3));
    expect(await readPartCounts(root, "infeed", "rev01")).toEqual({ placed: 3, skipped: 1, size: [210, 10, 10] });
  });

  it("gives no size when the part list places nothing", async () => {
    await publishCache(held, "rev01", "parts", partsFile(0));
    expect(await readPartCounts(root, "infeed", "rev01")).toEqual({ placed: 0, skipped: 1, size: null });
  });

  it("reads the part list again only once its file changed", async () => {
    const file = modulePaths(root, "infeed").revisionCache("rev01").parts;
    const then = new Date("2026-12-01T09:00:00Z");
    await publishCache(held, "rev01", "parts", partsFile(2));
    await utimes(file, then, then);
    expect(await readPartCounts(root, "infeed", "rev01")).toEqual({ placed: 2, skipped: 1, size: [110, 10, 10] });

    // The same size and time, but no longer JSON: reading it again would fail.
    await writeFile(file, " ".repeat((await stat(file)).size));
    await utimes(file, then, then);
    expect(await readPartCounts(root, "infeed", "rev01")).toEqual({ placed: 2, skipped: 1, size: [110, 10, 10] });
  });
});

describe("publishModel", () => {
  /** A finished model folder on this computer, as the pack step leaves it, made from the STEP file `from`. */
  async function finishedModel(from: string): Promise<string> {
    const folder = await makeLocalJobFolder();
    const file: ModelFile = {
      format: 1,
      sha256: from,
      recipe: CACHE_RECIPE,
      madeAt: new Date().toISOString(),
      madeBy: { user: "Engineer A", computer: "Computer A" },
      mode: "whole",
      files: { model: 1, far: 1 },
      counts: { parts: 1, shapes: 1, triangles: 12, farTriangles: 12 },
      seconds: {},
      peakMemory: 0,
      warnings: [],
    };
    await Promise.all([writeFile(path.join(folder, "model.glb"), "g"), writeFile(path.join(folder, "model-far.glb"), "g"), writeFile(path.join(folder, "model.json"), JSON.stringify(file))]);
    return folder;
  }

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

    await removeLocalJobFolders();
    expect(await tree(localCacheFolder())).not.toContain("jobs/");
    // The next job still gets its folder.
    await expect(makeLocalJobFolder()).resolves.toBeTruthy();
  });
});
