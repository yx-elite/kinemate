import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { beforeEach, describe, expect, it } from "vitest";
import { LockLostError, NoSourceRevisionError, VersionNotFoundError } from "./errors.ts";
import { cleanLeftovers } from "./leftovers.ts";
import { type HeldLock } from "./lock/lock.ts";
import { releaseLock, takeLock } from "./lock/take-lock.ts";
import { modulePaths } from "./paths.ts";
import { importStep } from "./revisions.ts";
import { stepText, tempFolder, tree, useTempHome } from "./test-helpers.ts";
import { deleteVersion, listVersions, saveVersion } from "./versions.ts";

let root: string;
let held: HeldLock;
const versions = () => modulePaths(root, "infeed").versions;
const importFile = (seed: string) => importStep(held, { name: `${seed}.stp`, body: Readable.from([stepText(seed)]) });
const ids = async () => (await listVersions(root, "infeed")).map((version) => version.id);
/** Saves a version made from a new STEP file, so each one has something new. */
const saveNew = async (seed: string) => {
  await importFile(seed);
  return saveVersion(held);
};
const someoneTakesOver = async () => {
  await releaseLock(held);
  await takeLock(root, "infeed", { user: "Engineer B", computer: "Computer B" });
};

beforeEach(async () => {
  root = await tempFolder("versions");
  const paths = modulePaths(root, "infeed");
  await Promise.all([mkdir(paths.source, { recursive: true }), mkdir(paths.versions, { recursive: true })]);
  held = await takeLock(root, "infeed");
});

// Imports also keep a local copy, which must never land in your real cache folder.
useTempHome();

describe("saveVersion", () => {
  it("saves v001/version.json, made from the newest STEP file, by the builder", async () => {
    await importFile("a");
    const result = await saveNew("b");

    expect(await tree(versions())).toEqual(["v001/", "v001/version.json"]);
    const saved = JSON.parse(await readFile(path.join(versions(), "v001", "version.json"), "utf8"));
    expect(saved).toEqual({ format: 1, revision: "rev02", savedAt: expect.any(String), savedBy: held.lock.builder });
    expect(result).toEqual({ kind: "saved", version: { id: "v001", ...saved, format: undefined } });
  });

  it('says "same" when nothing changed since the newest version, and saves nothing', async () => {
    await saveNew("a");
    expect(await saveVersion(held)).toMatchObject({ kind: "same", version: { id: "v001" } });
    expect(await ids()).toEqual(["v001"]);

    expect(await saveNew("b")).toMatchObject({ kind: "saved", version: { id: "v002", revision: "rev02" } });
  });

  it("refuses before the first import, and saves nothing", async () => {
    await expect(saveVersion(held)).rejects.toBeInstanceOf(NoSourceRevisionError);
    expect(await tree(versions())).toEqual([]);
  });

  it("refuses when you are no longer the builder, and saves nothing", async () => {
    await importFile("a");
    await someoneTakesOver();
    await expect(saveVersion(held)).rejects.toBeInstanceOf(LockLostError);
    expect(await tree(versions())).toEqual([]);
  });

  it("never gives two saves at the same moment the same number", async () => {
    await importFile("a");
    const results = await Promise.all(Array.from({ length: 20 }, () => saveVersion(held)));
    const saved = results.filter((result) => result.kind === "saved").map((result) => result.version.id);
    expect(new Set(saved).size).toBe(saved.length);
    expect((await ids()).sort()).toEqual(saved.sort());
  });

  it("follows v999 with v1000, and lists v1000 first", async () => {
    await importFile("a");
    await mkdir(path.join(versions(), "v999"));
    await writeFile(path.join(versions(), "v999", "version.json"), JSON.stringify({ format: 1, revision: "rev00", savedAt: new Date().toISOString(), savedBy: held.lock.builder }));
    expect(await saveVersion(held)).toMatchObject({ version: { id: "v1000" } });
    expect(await ids()).toEqual(["v1000", "v999"]);
  });
});

describe("listVersions", () => {
  it("lists the newest first, and leaves out an unfinished save", async () => {
    for (const seed of ["a", "b", "c"]) await saveNew(seed);
    await mkdir(path.join(versions(), "v004"));
    expect(await ids()).toEqual(["v003", "v002", "v001"]);
  });

  it("is empty for a module with no versions folder", async () => {
    expect(await listVersions(root, "gripper")).toEqual([]);
  });
});

describe("deleteVersion", () => {
  it("takes the version off the list, and never uses its number again", async () => {
    await saveNew("a");
    await saveNew("b");
    await deleteVersion(held, "v002");

    expect(await ids()).toEqual(["v001"]);
    expect(await tree(path.join(versions(), "v002"))).toEqual(["deleted.json"]);
    expect(await saveNew("c")).toMatchObject({ kind: "saved", version: { id: "v003" } });
  });

  it("compares a new save with the newest version still kept", async () => {
    await saveNew("a");
    await saveNew("b");
    await deleteVersion(held, "v002");
    // v001 was made from rev01, and the newest STEP file is rev02, so this is new again.
    expect(await saveVersion(held)).toMatchObject({ kind: "saved", version: { id: "v003", revision: "rev02" } });
  });

  it.each(["v009", "v001x", "../infeed", "rev01"])("says %s is no version", async (id) => {
    await saveNew("a");
    await expect(deleteVersion(held, id)).rejects.toBeInstanceOf(VersionNotFoundError);
    expect(await ids()).toEqual(["v001"]);
  });

  it("says a version deleted already is gone", async () => {
    await saveNew("a");
    await deleteVersion(held, "v001");
    await expect(deleteVersion(held, "v001")).rejects.toBeInstanceOf(VersionNotFoundError);
  });

  it("refuses when you are no longer the builder, and keeps the version", async () => {
    await saveNew("a");
    await someoneTakesOver();
    await expect(deleteVersion(held, "v001")).rejects.toBeInstanceOf(LockLostError);
    expect(await ids()).toEqual(["v001"]);
  });
});

describe("cleanLeftovers", () => {
  it("deletes a version folder a crash left empty, and keeps saved and deleted versions", async () => {
    await saveNew("a");
    await saveNew("b");
    await deleteVersion(held, "v002");
    await mkdir(path.join(versions(), "v003"));

    await cleanLeftovers(held);
    expect(await tree(versions())).toEqual(["v001/", "v001/version.json", "v002/", "v002/deleted.json"]);
    expect(await saveNew("c")).toMatchObject({ version: { id: "v003" } });
  });
});
