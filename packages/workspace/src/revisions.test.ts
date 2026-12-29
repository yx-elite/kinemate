import { createHash } from "node:crypto";
import { chmod, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { ImportCancelledError, LockLostError, ModuleNotFoundError, NotAStepFileError } from "./errors.ts";
import { type HeldLock } from "./lock/lock.ts";
import { releaseLock, takeLock } from "./lock/take-lock.ts";
import { localCacheFolder, localPaths, modulePaths } from "./paths.ts";
import { cleanLeftovers } from "./leftovers.ts";
import { currentRevision, importStep, listRevisions, showRevision } from "./revisions.ts";
import { stepText, tempFolder, tree, useTempHome } from "./test-helpers.ts";

// Imports also keep a local copy, which must never land in your real cache folder.
useTempHome();

let root: string;
let held: HeldLock;
const source = () => modulePaths(root, "infeed").source;

beforeEach(async () => {
  root = await tempFolder("revisions");
  await mkdir(source(), { recursive: true });
  held = await takeLock(root, "infeed");
});

/** `bytes` arriving in pieces of `size`, as an upload does. `beforePiece(i)` runs before piece i. */
async function* pieces(bytes: Buffer, size = 7, beforePiece?: (index: number) => Promise<void>) {
  for (let index = 0; index * size < bytes.length; index++) {
    await beforePiece?.(index);
    yield bytes.subarray(index * size, (index + 1) * size);
  }
}

const incoming = (bytes: Buffer, name = "Conveyor_Rev02.stp") => ({ name, body: pieces(bytes) });
const sha256 = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");

describe("importStep", () => {
  it("saves the file as rev01/model.step, with its name, size and SHA-256 in revision.json", async () => {
    const bytes = stepText("a");
    const result = await importStep(held, incoming(bytes));

    expect(result.kind).toBe("imported");
    expect(await tree(source())).toEqual(["rev01/", "rev01/model.step", "rev01/revision.json"]);
    expect(await readFile(path.join(source(), "rev01", "model.step"))).toEqual(bytes);
    const saved = JSON.parse(await readFile(path.join(source(), "rev01", "revision.json"), "utf8"));
    expect(saved).toMatchObject({ format: 1, fileName: "Conveyor_Rev02.stp", bytes: bytes.length, sha256: sha256(bytes), importedBy: held.lock.builder });
    expect(result.revision).toEqual({ id: "rev01", ...saved, format: undefined });
  });

  it("saves the design program the file's header names, read across the pieces of an upload", async () => {
    const bytes = Buffer.from("ISO-10303-21;\nHEADER;\nFILE_NAME('a.stp','2026',(''),(''),'pre','Autodesk Inventor 2025','');\nENDSEC;\nDATA;\nENDSEC;\nEND-ISO-10303-21;\n");
    expect((await importStep(held, incoming(bytes))).revision.program).toBe("Autodesk Inventor 2025");
    // A revision saved before the program was kept gets it from its STEP file when it is listed.
    const file = path.join(source(), "rev01", "revision.json");
    const { program: _, ...older } = JSON.parse(await readFile(file, "utf8"));
    await writeFile(file, JSON.stringify(older));
    expect((await listRevisions(root, "infeed"))[0]!.program).toBe("Autodesk Inventor 2025");
    // A header that names no program saves none.
    expect((await importStep(held, incoming(stepText("b")))).revision.program).toBeUndefined();
  });

  it("keeps a local copy, named by the same SHA-256 as the revision", async () => {
    const bytes = stepText("local");
    const { revision } = await importStep(held, incoming(bytes));

    const copy = await readFile(localPaths(revision.sha256).step);
    expect(sha256(copy)).toBe(revision.sha256);
    expect(await tree(localCacheFolder())).toEqual(["steps/", `steps/${revision.sha256}/`, `steps/${revision.sha256}/model.step`]);
  });

  it("keeps no local copy of a file that is not a STEP file", async () => {
    await expect(importStep(held, incoming(Buffer.from("not a step file at all")))).rejects.toThrow(NotAStepFileError);
    expect(await tree(localCacheFolder())).toEqual([]);
  });

  it("accepts a STEP file that starts with a byte order mark", async () => {
    await expect(importStep(held, incoming(Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), stepText("bom")])))).resolves.toMatchObject({ kind: "imported" });
  });

  it("accepts a STEP file that starts with blank lines, however it arrives", async () => {
    const bytes = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from("\r\n \t\n".repeat(20)), stepText("blank")]);
    await expect(importStep(held, { name: "blank.stp", body: pieces(bytes, 1) })).resolves.toMatchObject({ kind: "imported", revision: { bytes: bytes.length } });
  });

  it.each([
    ["a file of blank lines", Buffer.from("\n".repeat(200))],
    ["words before the header", Buffer.concat([Buffer.from("\nHello\n"), stepText("late")])],
    ["a text file", Buffer.from("Hello, this is not a model.\n")],
    ["an empty file", Buffer.alloc(0)],
    ["a file shorter than the header", Buffer.from("ISO-1")],
  ])("refuses %s and saves nothing", async (_, bytes) => {
    await expect(importStep(held, incoming(bytes, "notes.stp"))).rejects.toBeInstanceOf(NotAStepFileError);
    expect(await tree(source())).toEqual([]);
  });

  it('says "same file" for a file saved before, and saves no new revision', async () => {
    await importStep(held, incoming(stepText("a"), "first name.stp"));
    const again = await importStep(held, incoming(stepText("a"), "renamed.step"));

    expect(again).toMatchObject({ kind: "same", revision: { id: "rev01", fileName: "first name.stp" } });
    expect((await listRevisions(root, "infeed")).map((revision) => revision.id)).toEqual(["rev01"]);
  });

  it("refuses when you are no longer the builder, and saves nothing", async () => {
    await releaseLock(held);
    await takeLock(root, "infeed", { user: "Engineer B", computer: "Computer B" });
    await expect(importStep(held, incoming(stepText("a")))).rejects.toBeInstanceOf(LockLostError);
    expect(await tree(source())).toEqual([]);
  });

  it("fails, saving nothing, when someone takes over halfway through", async () => {
    const takeOverAtPiece = async (index: number) => {
      if (index !== 3) return;
      await releaseLock(held);
      await takeLock(root, "infeed", { user: "Engineer B", computer: "Computer B" });
    };
    const body = pieces(stepText("a"), 7, takeOverAtPiece);
    await expect(importStep(held, { name: "a.stp", body })).rejects.toBeInstanceOf(LockLostError);
    expect(await tree(source())).toEqual([]);
  });

  // Windows deletes no folder with an open file in it, and the import holds one open.
  it.skipIf(process.platform === "win32")("leaves nothing when someone deletes the module halfway through, so no broken module comes back", async () => {
    const body = pieces(stepText("a"), 7, async (index) => {
      if (index === 3) await rm(modulePaths(root, "infeed").root, { recursive: true });
    });
    await expect(importStep(held, { name: "a.stp", body })).rejects.toBeInstanceOf(LockLostError);
    expect(await tree(path.join(root, "modules"))).toEqual([]);
  });

  it("leaves nothing when cancelled halfway", async () => {
    const cancel = new AbortController();
    const body = pieces(stepText("a"), 7, async (index) => {
      if (index === 3) cancel.abort();
    });
    await expect(importStep(held, { name: "a.stp", body }, cancel.signal)).rejects.toBeInstanceOf(ImportCancelledError);
    expect(await tree(source())).toEqual([]);
  });

  it("never deletes a teammate's revision when cancelled after they took over and imported", async () => {
    const cancel = new AbortController();
    const body = pieces(stepText("a"), 7, async (index) => {
      if (index !== 3) return;
      // This helper stops building; a teammate starts, cleans up and imports; then this import is cancelled.
      await releaseLock(held);
      const theirs = await takeLock(root, "infeed", { user: "Engineer B", computer: "Computer B" });
      await cleanLeftovers(theirs);
      await importStep(theirs, incoming(stepText("b")));
      cancel.abort();
    });
    await expect(importStep(held, { name: "a.stp", body }, cancel.signal)).rejects.toBeInstanceOf(ImportCancelledError);
    expect((await listRevisions(root, "infeed")).map((revision) => revision.importedBy.user)).toEqual(["Engineer B"]);
  });

  it("never brings back a module someone removed", async () => {
    await rm(modulePaths(root, "infeed").root, { recursive: true, force: true });
    await expect(importStep(held, incoming(stepText("a")))).rejects.toBeInstanceOf(ModuleNotFoundError);
    expect(await tree(root)).toEqual(["modules/"]);
  });

  it("gives two imports at the same moment rev01 and rev02", async () => {
    const results = await Promise.all([importStep(held, incoming(stepText("a"))), importStep(held, incoming(stepText("b")))]);
    expect(results.map((result) => result.revision.id).sort()).toEqual(["rev01", "rev02"]);
  });
});

describe("listRevisions", () => {
  it("lists the newest first, and leaves out an unfinished import", async () => {
    for (const seed of ["a", "b", "c"]) await importStep(held, incoming(stepText(seed)));
    await mkdir(path.join(source(), "rev04"));
    expect((await listRevisions(root, "infeed")).map((revision) => revision.id)).toEqual(["rev03", "rev02", "rev01"]);
  });

  it("is empty for a module with no source folder", async () => {
    expect(await listRevisions(root, "gripper")).toEqual([]);
    expect(await currentRevision(root, "gripper")).toBeNull();
  });

  it("names the newest finished revision as the latest", async () => {
    for (const seed of ["a", "b"]) await importStep(held, incoming(stepText(seed)));
    await mkdir(path.join(source(), "rev03"));
    expect(await currentRevision(root, "infeed")).toBe("rev02");
  });
});

describe("currentRevision", () => {
  const importSeed = (seed: string) => importStep(held, incoming(stepText(seed)));

  it("is the one a restore chose until a newer STEP file is imported, then the newest", async () => {
    for (const seed of ["a", "b"]) await importSeed(seed);
    await showRevision(held, "rev01");
    expect(await currentRevision(root, "infeed")).toBe("rev01");
    await importSeed("c");
    expect(await currentRevision(root, "infeed")).toBe("rev03");
  });

  it("is the revision whose file you import again", async () => {
    for (const seed of ["a", "b"]) await importSeed(seed);
    expect(await importSeed("a")).toMatchObject({ kind: "same", revision: { id: "rev01" } });
    expect(await currentRevision(root, "infeed")).toBe("rev01");
    await importSeed("b");
    expect(await currentRevision(root, "infeed")).toBe("rev02");
  });

  it("stays when a file is imported only to look at, which a module's first file never is", async () => {
    const look = (seed: string) => importStep(held, incoming(stepText(seed)), undefined, { waits: true });
    await look("a");
    expect(await currentRevision(root, "infeed")).toBe("rev01");
    await look("b");
    expect(await currentRevision(root, "infeed")).toBe("rev01");
    expect(await listRevisions(root, "infeed")).toMatchObject([{ id: "rev02", waits: true }, { id: "rev01" }]);
    // The same file again is no news either, but importing it as ever puts the module on it.
    expect(await look("b")).toMatchObject({ kind: "same", revision: { id: "rev02" } });
    expect(await currentRevision(root, "infeed")).toBe("rev01");
    await importSeed("b");
    expect(await currentRevision(root, "infeed")).toBe("rev02");
    await look("c");
    expect(await currentRevision(root, "infeed")).toBe("rev02");
  });

  it("counts a current.json that can't be read, or names a revision that is gone, as no choice", async () => {
    for (const seed of ["a", "b"]) await importSeed(seed);
    const current = modulePaths(root, "infeed").current;
    await writeFile(current, "{ broken");
    expect(await currentRevision(root, "infeed")).toBe("rev02");
    await showRevision(held, "rev01");
    await rm(path.join(source(), "rev01"), { recursive: true });
    expect(await currentRevision(root, "infeed")).toBe("rev02");
  });

  it("is chosen only by the builder", async () => {
    await importSeed("a");
    await releaseLock(held);
    await takeLock(root, "infeed", { user: "Engineer B", computer: "Computer B" });
    await expect(showRevision(held, "rev01")).rejects.toBeInstanceOf(LockLostError);
  });
});

describe("cleanLeftovers", () => {
  it("deletes what a crashed import left, and keeps every finished revision", async () => {
    await importStep(held, incoming(stepText("a")));
    await mkdir(path.join(source(), ".importing-crashed"));
    await writeFile(path.join(source(), ".importing-crashed", "model.step"), stepText("half"));
    await mkdir(path.join(source(), "rev02"));

    await cleanLeftovers(held);
    expect(await tree(source())).toEqual(["rev01/", "rev01/model.step", "rev01/revision.json"]);
  });

  // Windows has no folder permissions to take away like this, and root may read anything.
  it.skipIf(process.platform === "win32" || process.getuid?.() === 0)("never deletes a revision it can't check", async () => {
    await importStep(held, incoming(stepText("a")));
    await chmod(path.join(source(), "rev01"), 0o000);
    try {
      await expect(cleanLeftovers(held)).rejects.toThrow();
    } finally {
      await chmod(path.join(source(), "rev01"), 0o755);
    }
    expect(await tree(source())).toEqual(["rev01/", "rev01/model.step", "rev01/revision.json"]);
  });
});
