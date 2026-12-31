import { readFileSync } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { draftOf, mergeProposal, Proposal } from "@kinemate/schema";
import { beforeEach, describe, expect, it } from "vitest";
import { LockLostError, NoSourceRevisionError, RevisionNotFoundError, VersionNotFoundError } from "./errors.ts";
import { cleanLeftovers } from "./leftovers.ts";
import { type HeldLock } from "./lock/lock.ts";
import { releaseLock, takeLock } from "./lock/take-lock.ts";
import { modulePaths } from "./paths.ts";
import { listProposals, saveProposal } from "./proposals.ts";
import { importStep } from "./revisions.ts";
import { listHistory } from "./history.ts";
import { readLook } from "./look.ts";
import { switchMark } from "./machine.ts";
import { acceptProposal, readMotion, saveMotion } from "./motion.ts";
import { readPlacement, savePlacement } from "./placement.ts";
import { currentRevision } from "./revisions.ts";
import { stepText, tempFolder, tree, useTempHome } from "./test-helpers.ts";
import { deleteVersion, listVersions, readVersion, restoreVersion, saveVersion, setVersionNote, versionList } from "./versions.ts";

const proposal = Proposal.parse(JSON.parse(readFileSync(new URL("../../schema/test/proposal-problems.json", import.meta.url), "utf-8")).proposal);
const motion = mergeProposal(null, "p001", proposal);
/** What every full version holds besides version.json, with no motion accepted yet. */
const MACHINE = ["look.json", "placement.json"];
const folder = (id: string) => MACHINE.map((name) => `${id}/${name}`);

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
  it("saves v001 as a full copy, made from the newest STEP file, by the builder", async () => {
    await importFile("a");
    await saveMotion(held, motion);
    await savePlacement(held, { format: 1, up: "y" });
    const result = await saveNew("b");

    expect(await tree(versions())).toEqual(["v001/", "v001/look.json", "v001/motion.json", "v001/placement.json", "v001/version.json"]);
    const saved = JSON.parse(await readFile(path.join(versions(), "v001", "version.json"), "utf8"));
    expect(saved).toEqual({ format: 1, revision: "rev02", savedAt: expect.any(String), savedBy: held.lock.builder, full: true });
    expect(result).toEqual({ kind: "saved", version: { id: "v001", ...saved, format: undefined } });
    expect(JSON.parse(await readFile(path.join(versions(), "v001", "motion.json"), "utf8"))).toEqual(motion);
    expect(JSON.parse(await readFile(path.join(versions(), "v001", "placement.json"), "utf8"))).toEqual({ format: 1, up: "y" });
  });

  it('says "same" only while the STEP file, motion, look and placement are all as the newest version keeps them', async () => {
    await saveNew("a");
    await saveMotion(held, motion);
    expect(await saveVersion(held)).toMatchObject({ kind: "saved", version: { id: "v002" } });
    expect(await saveVersion(held)).toMatchObject({ kind: "same", version: { id: "v002" } });
    await savePlacement(held, { format: 1, up: "y" });
    expect(await saveVersion(held)).toMatchObject({ kind: "saved", version: { id: "v003" } });
  });

  it("keeps a note with the version, and lists it", async () => {
    await importFile("a");
    expect(await saveVersion(held, "Before the gripper change")).toMatchObject({ kind: "saved", version: { id: "v001", note: "Before the gripper change" } });
    expect(await listVersions(root, "infeed")).toEqual([expect.objectContaining({ id: "v001", note: "Before the gripper change" })]);
  });

  it('says "same" when nothing changed since a version, and saves nothing', async () => {
    await saveNew("a");
    expect(await saveVersion(held)).toMatchObject({ kind: "same", version: { id: "v001" } });
    expect(await ids()).toEqual(["v001"]);

    expect(await saveNew("b")).toMatchObject({ kind: "saved", version: { id: "v002", revision: "rev02" } });
    // Back on rev01 as v001 keeps it: that older version already holds the work.
    await importFile("a");
    expect(await saveVersion(held)).toMatchObject({ kind: "same", version: { id: "v001" } });
  });

  it("passes over a version whose files can't be read, for a save and for the list", async () => {
    await saveNew("a");
    await writeFile(path.join(versions(), "v001", "look.json"), "{");
    await saveMotion(held, motion);
    expect(await saveVersion(held)).toMatchObject({ kind: "saved", version: { id: "v002" } });
    expect(await versionList(root, "infeed")).toMatchObject({ versions: [{ id: "v002" }, { id: "v001" }], live: "v002" });
  });

  it("lists the others when one version can't be read, says why, and saves and restores beside it", async () => {
    await saveNew("a");
    await saveMotion(held, motion);
    await saveVersion(held);
    await saveNew("b");
    for (const id of ["v001", "v003"]) await writeFile(path.join(versions(), id, "version.json"), "{ cut");

    const { versions: listed, broken, live } = await versionList(root, "infeed");
    expect(listed.map(({ id }) => id)).toEqual(["v002"]);
    expect(live).toBeNull();
    expect(broken).toHaveLength(2);
    for (const id of ["v001", "v003"]) expect(broken).toContainEqual({ id, problem: expect.stringContaining("version.json") });

    // Restoring saves first. That save never takes the number of a version that can't be read.
    expect(await restoreVersion(held, "v002")).toMatchObject({ before: { version: { id: "v004" } } });
    expect(await currentRevision(root, "infeed")).toBe("rev01");
    // One that can't be read says so itself, and not that it doesn't exist.
    await expect(readVersion(root, "infeed", "v001")).rejects.toMatchObject({ code: "INVALID_FILE" });
  });

  it("asks for an update for a version of a newer Kinemate, and never restores or deletes it", async () => {
    await saveNew("a");
    await saveNew("b");
    // Not the newest one, as when a newer version was copied in by hand. The newest keeps the whole module from being changed: see newer.test.ts.
    await writeFile(path.join(versions(), "v001", "version.json"), JSON.stringify({ format: 99 }));

    expect((await versionList(root, "infeed")).broken).toEqual([{ id: "v001", problem: expect.stringContaining("Update Kinemate") }]);
    await expect(restoreVersion(held, "v001")).rejects.toMatchObject({ code: "NEWER_FORMAT" });
    await expect(deleteVersion(held, "v001")).rejects.toMatchObject({ code: "NEWER_FORMAT" });
    expect(await ids()).toEqual(["v002"]);
  });

  it("says which version keeps the module just as it is now, if any", async () => {
    expect(await versionList(root, "infeed")).toEqual({ versions: [], broken: [], live: null });
    await saveNew("a");
    await saveMotion(held, motion);
    await saveVersion(held);
    expect(await versionList(root, "infeed")).toMatchObject({ versions: [{ id: "v002" }, { id: "v001" }], live: "v002" });
    await restoreVersion(held, "v001");
    expect((await versionList(root, "infeed")).live).toBe("v001");
    await savePlacement(held, { format: 1, up: "y" });
    expect((await versionList(root, "infeed")).live).toBeNull();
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

  it("makes the versions folder when the module has none", async () => {
    await importFile("a");
    await rm(versions(), { recursive: true });
    expect(await saveVersion(held)).toMatchObject({ version: { id: "v001" } });
    expect(await saveNew("b")).toMatchObject({ version: { id: "v002" } });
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
    expect(await tree(path.join(versions(), "v002"))).toEqual(["deleted.json", ...MACHINE]);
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
    await mkdir(path.join(versions(), ".saving-left"));
    await writeFile(path.join(versions(), ".saving-left", "look.json"), "{}");

    await cleanLeftovers(held);
    expect(await tree(versions())).toEqual(["v001/", ...folder("v001"), "v001/version.json", "v002/", "v002/deleted.json", ...folder("v002")]);
    expect(await saveNew("c")).toMatchObject({ version: { id: "v003" } });
  });
});

describe("readVersion", () => {
  it("gives a version and the motion, look and placement it kept, while the module goes on changing", async () => {
    await importFile("a");
    await saveMotion(held, motion);
    await savePlacement(held, { format: 1, up: "y" });
    await saveVersion(held, "Before the gripper change");
    await saveMotion(held, { ...motion, steps: [] });
    const { version, machine } = await readVersion(root, "infeed", "v001");
    expect(version).toMatchObject({ id: "v001", revision: "rev01", note: "Before the gripper change" });
    expect(machine).toEqual({ motion, look: { format: 1 }, placement: { format: 1, up: "y" } });
  });

  it("gives no motion and nothing chosen for a version from before versions kept them, and refuses one that isn't there", async () => {
    await importFile("a");
    await saveMotion(held, motion);
    await mkdir(path.join(versions(), "v001"));
    await writeFile(path.join(versions(), "v001", "version.json"), JSON.stringify({ format: 1, revision: "rev01", savedAt: new Date().toISOString(), savedBy: held.lock.builder }));
    expect((await readVersion(root, "infeed", "v001")).machine).toEqual({ motion: null, look: { format: 1 }, placement: { format: 1 } });
    await expect(readVersion(root, "infeed", "v002")).rejects.toBeInstanceOf(VersionNotFoundError);
    await expect(readVersion(root, "infeed", "../infeed")).rejects.toBeInstanceOf(VersionNotFoundError);
  });
});

describe("setVersionNote", () => {
  it("writes, changes and clears a version's note, and only for a version that is there", async () => {
    await saveNew("a");
    expect(await setVersionNote(held, "v001", "First run")).toMatchObject({ id: "v001", note: "First run" });
    await setVersionNote(held, "v001", "First good run");
    expect((await listVersions(root, "infeed"))[0].note).toBe("First good run");
    expect(await setVersionNote(held, "v001", null)).not.toHaveProperty("note");
    expect((await listVersions(root, "infeed"))[0]).not.toHaveProperty("note");
    await deleteVersion(held, "v001");
    await expect(setVersionNote(held, "v001", "Gone")).rejects.toBeInstanceOf(VersionNotFoundError);
    await expect(setVersionNote(held, "../infeed", "No")).rejects.toBeInstanceOf(VersionNotFoundError);
  });

  it("refuses when you are no longer the builder, and keeps the note", async () => {
    await importFile("a");
    await saveVersion(held, "Kept");
    await someoneTakesOver();
    await expect(setVersionNote(held, "v001", "Changed")).rejects.toBeInstanceOf(LockLostError);
    await expect(setVersionNote(held, "v001", null)).rejects.toBeInstanceOf(LockLostError);
    expect((await listVersions(root, "infeed"))[0].note).toBe("Kept");
  });
});

describe("restoreVersion", () => {
  /** Restores v002 while v001 keeps the work as it is now: nothing is saved first, so the two versions are all there is. */
  async function backToV002() {
    expect(await restoreVersion(held, "v002")).toMatchObject({ before: { kind: "same", version: { id: "v001" } } });
    expect(await ids()).toEqual(["v002", "v001"]);
  }

  it("saves the work first, then brings back the version's motion, look and placement, and its STEP file", async () => {
    await importFile("a");
    await saveMotion(held, motion);
    await saveVersion(held);
    await importFile("b");
    const later = { ...motion, target: 4 };
    await saveMotion(held, later);
    await savePlacement(held, { format: 1, up: "y" });

    const result = await restoreVersion(held, "v001");
    expect(result).toMatchObject({ before: { kind: "saved", version: { id: "v002", revision: "rev02", note: "Before restoring v001" } }, restored: { id: "v001", revision: "rev01" } });
    expect(await readMotion(root, "infeed")).toEqual(motion);
    expect(await readPlacement(root, "infeed")).toEqual({ format: 1 });
    expect(await readLook(root, "infeed")).toEqual({ format: 1 });
    expect(await currentRevision(root, "infeed")).toBe("rev01");
    // The work from before is all in v002.
    expect(JSON.parse(await readFile(path.join(versions(), "v002", "motion.json"), "utf8"))).toEqual(later);

    // Going back to v002 saves nothing first: v001 keeps the work as it is now.
    await backToV002();
    expect(await readMotion(root, "infeed")).toEqual(later);
    expect(await currentRevision(root, "infeed")).toBe("rev02");
  });

  it("saves nothing first when a version keeps the work already, also right after another restore", async () => {
    await saveNew("a");
    expect(await restoreVersion(held, "v001")).toMatchObject({ before: { kind: "same", version: { id: "v001" } } });
    expect(await ids()).toEqual(["v001"]);
    await saveMotion(held, motion);
    await saveVersion(held);
    await restoreVersion(held, "v001");
    await backToV002();
  });

  it("plays the motion it brought back, and no proposal from before the restore, until Kinora hands in a new one", async () => {
    const run = { adapter: "claude-code" as const, model: "claude-opus-5-5", usd: 0.3, usdExact: false, seconds: 50 };
    const handIn = async () => saveProposal(held, { format: 1, revision: (await currentRevision(root, "infeed"))!, mark: (await switchMark(root, "infeed")) || undefined, sha256: "a".repeat(64), recipe: 1, madeAt: "2026-12-12T10:00:00.000Z", madeBy: held.lock.builder, run, hint: "", proposal, questions: [] });
    /** The proposal the Motion page plays as a draft over the saved motion, or null while the saved one plays. */
    const draft = async () => draftOf(await readMotion(root, "infeed"), (await listProposals(root, "infeed"))[0])?.fromProposal ?? null;
    await importFile("a");
    await acceptProposal(held, await handIn());
    await saveVersion(held);
    await acceptProposal(held, await handIn());
    await saveVersion(held);

    await restoreVersion(held, "v001");
    expect((await readMotion(root, "infeed"))?.fromProposal).toBe("p001");
    expect(await draft()).toBeNull();
    // Importing the file it is on, or a new one, changes no motion, so it plays on.
    await importFile("a");
    expect(await draft()).toBeNull();
    await importFile("b");
    expect(await draft()).toBeNull();

    expect(await handIn()).toBe("p003");
    expect(await draft()).toBe("p003");
    // Back on a version, a draft nobody accepted makes way for the version's motion too.
    await restoreVersion(held, "v002");
    expect((await readMotion(root, "infeed"))?.fromProposal).toBe("p002");
    expect(await draft()).toBeNull();
  });

  it("takes away a motion the version didn't have", async () => {
    await saveNew("a");
    await saveMotion(held, motion);
    await restoreVersion(held, "v001");
    expect(await readMotion(root, "infeed")).toBeNull();
  });

  it("brings back only the STEP file of a version from before versions kept the rest", async () => {
    await importFile("a");
    await mkdir(path.join(versions(), "v001"));
    await writeFile(path.join(versions(), "v001", "version.json"), JSON.stringify({ format: 1, revision: "rev01", savedAt: new Date().toISOString(), savedBy: held.lock.builder }));
    await importFile("b");
    await saveMotion(held, motion);
    await restoreVersion(held, "v001");
    expect(await readMotion(root, "infeed")).toEqual(motion);
    expect(await currentRevision(root, "infeed")).toBe("rev01");
  });

  it("refuses a version that isn't there, or when you are no longer the builder, and changes nothing", async () => {
    await saveNew("a");
    await expect(restoreVersion(held, "v009")).rejects.toBeInstanceOf(VersionNotFoundError);
    await saveMotion(held, motion);
    await someoneTakesOver();
    await expect(restoreVersion(held, "v001")).rejects.toBeInstanceOf(LockLostError);
    expect(await readMotion(root, "infeed")).toEqual(motion);
    expect(await ids()).toEqual(["v001"]);
  });

  it("refuses a version whose STEP file is gone, before it saves or changes anything", async () => {
    await saveNew("a");
    await importFile("b");
    await saveMotion(held, motion);
    await rm(path.dirname(modulePaths(root, "infeed").revision("rev01").file), { recursive: true });
    await expect(restoreVersion(held, "v001")).rejects.toBeInstanceOf(RevisionNotFoundError);
    expect(await readMotion(root, "infeed")).toEqual(motion);
    expect(await ids()).toEqual(["v001"]);
  });

  it("writes down each save, restore and delete in the history, newest first", async () => {
    await saveNew("a");
    await saveMotion(held, motion);
    await restoreVersion(held, "v001");
    await deleteVersion(held, "v002");
    const { events } = await listHistory(root, "infeed");
    expect(events.map(({ kind, version, before }) => ({ kind, version, before }))).toEqual([
      { kind: "delete-version", version: "v002", before: undefined },
      { kind: "restore", version: "v001", before: "v002" },
      { kind: "save", version: "v002", before: undefined },
      { kind: "save", version: "v001", before: undefined },
    ]);
    expect(events.every((event) => event.by.user === held.lock.builder.user)).toBe(true);
  });

  it("matches a saved version even when its JSON files have different key order or formatting", async () => {
    await importFile("a");
    await saveMotion(held, motion);
    await savePlacement(held, { format: 1, up: "y" });
    await saveVersion(held);
    // Rewrite v001/placement.json with reversed key order and compact formatting so byte comparison differs.
    await writeFile(path.join(versions(), "v001", "placement.json"), '{"up":"y","format":1}');
    expect(await saveVersion(held)).toMatchObject({ kind: "same", version: { id: "v001" } });
    expect((await versionList(root, "infeed")).live).toBe("v001");

    // And an older version whose `up` lived in look.json (with no placement.json) still matches.
    await rm(path.join(versions(), "v001", "placement.json"));
    await writeFile(path.join(versions(), "v001", "look.json"), '{"format":1,"up":"y"}');
    expect((await versionList(root, "infeed")).live).toBe("v001");
  });
});
