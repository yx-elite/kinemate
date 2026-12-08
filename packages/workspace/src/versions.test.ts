import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { beforeEach, describe, expect, it } from "vitest";
import { LockLostError, NoSourceRevisionError } from "./errors.ts";
import { cleanLeftovers } from "./leftovers.ts";
import { type HeldLock } from "./lock/lock.ts";
import { releaseLock, takeLock } from "./lock/take-lock.ts";
import { modulePaths } from "./paths.ts";
import { importStep } from "./revisions.ts";
import { stepText, tempFolder, tree } from "./test-helpers.ts";
import { listVersions, saveVersion } from "./versions.ts";

let root: string;
let held: HeldLock;
const versions = () => modulePaths(root, "infeed").versions;
const importFile = (seed: string) => importStep(held, { name: `${seed}.stp`, body: Readable.from([stepText(seed)]) });
const ids = async () => (await listVersions(root, "infeed")).map((version) => version.id);

beforeEach(async () => {
  root = await tempFolder("versions");
  const paths = modulePaths(root, "infeed");
  await Promise.all([mkdir(paths.source, { recursive: true }), mkdir(paths.versions, { recursive: true })]);
  held = await takeLock(root, "infeed");
});

describe("saveVersion", () => {
  it("saves v001/version.json, made from the newest STEP file, by the builder", async () => {
    await importFile("a");
    await importFile("b");
    const version = await saveVersion(held);

    expect(await tree(versions())).toEqual(["v001/", "v001/version.json"]);
    const saved = JSON.parse(await readFile(path.join(versions(), "v001", "version.json"), "utf8"));
    expect(saved).toEqual({ format: 1, revision: "rev02", savedAt: expect.any(String), savedBy: held.lock.builder });
    expect(version).toEqual({ id: "v001", ...saved, format: undefined });
  });

  it("refuses before the first import, and saves nothing", async () => {
    await expect(saveVersion(held)).rejects.toBeInstanceOf(NoSourceRevisionError);
    expect(await tree(versions())).toEqual([]);
  });

  it("refuses when you are no longer the builder, and saves nothing", async () => {
    await importFile("a");
    await releaseLock(held);
    await takeLock(root, "infeed", { user: "Engineer B", computer: "Computer B" });
    await expect(saveVersion(held)).rejects.toBeInstanceOf(LockLostError);
    expect(await tree(versions())).toEqual([]);
  });

  it("gives 80 saves at the same moment 80 different numbers", async () => {
    await importFile("a");
    const saved = await Promise.all(Array.from({ length: 80 }, () => saveVersion(held)));
    expect(new Set(saved.map((version) => version.id)).size).toBe(80);
    expect(await ids()).toHaveLength(80);
  });

  it("follows v999 with v1000, and lists v1000 first", async () => {
    await importFile("a");
    await mkdir(path.join(versions(), "v999"));
    await writeFile(path.join(versions(), "v999", "version.json"), JSON.stringify({ format: 1, revision: "rev01", savedAt: new Date().toISOString(), savedBy: held.lock.builder }));
    expect(await saveVersion(held)).toMatchObject({ id: "v1000" });
    expect(await ids()).toEqual(["v1000", "v999"]);
  });
});

describe("listVersions", () => {
  it("lists the newest first, and leaves out an unfinished save", async () => {
    await importFile("a");
    for (let count = 0; count < 3; count++) await saveVersion(held);
    await mkdir(path.join(versions(), "v004"));
    expect(await ids()).toEqual(["v003", "v002", "v001"]);
  });

  it("is empty for a module with no versions folder", async () => {
    expect(await listVersions(root, "gripper")).toEqual([]);
  });
});

describe("cleanLeftovers", () => {
  it("deletes a version folder a crash left without version.json, and keeps every saved version", async () => {
    await importFile("a");
    await saveVersion(held);
    await mkdir(path.join(versions(), "v002"));

    await cleanLeftovers(held);
    expect(await tree(versions())).toEqual(["v001/", "v001/version.json"]);
    expect(await saveVersion(held)).toMatchObject({ id: "v002" });
  });
});
