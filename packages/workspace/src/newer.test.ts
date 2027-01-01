import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { setTimeout as sleep } from "node:timers/promises";
import { CACHE_RECIPE, EMPTY_MOTION, type NewerPart, PlacementFile, WorkspaceFile } from "@kinemate/schema";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { addFullModule } from "../test/full-module.ts";
import { contents, saveNewer } from "../test/newer-files.ts";
import { addModule } from "./add-module.ts";
import { makeJobFolder, openModelFile, publishCache, publishModel, readCache, readCacheText, readPartCounts } from "./cache.ts";
import { createWorkspace } from "./create-workspace.ts";
import { deleteModule, deleteWorkspace } from "./delete.ts";
import { KinemateError } from "./errors.ts";
import { readJson } from "./fs/read-json.ts";
import { writeJsonSafely } from "./fs/write-json-safely.ts";
import { startJobBeat } from "./job-file.ts";
import { listModules } from "./list-modules.ts";
import { startHeartbeat } from "./lock/heartbeat.ts";
import { type HeldLock, lockStanding } from "./lock/lock.ts";
import { releaseLock, takeLock, takeOver } from "./lock/take-lock.ts";
import { changeLook, readLook } from "./look.ts";
import { acceptProposal, changeMotion, readMotion, saveMotion } from "./motion.ts";
import { newerIn } from "./newer.ts";
import { openMachine } from "./open-machine.ts";
import { type ModulePaths, modulePaths, workspacePaths } from "./paths.ts";
import { readPlacement, savePlacement } from "./placement.ts";
import { listProposals, readNewestProposal, saveProposal } from "./proposals.ts";
import { renameModule } from "./rename-module.ts";
import { renameWorkspace } from "./rename-workspace.ts";
import { importStep, listRevisions, showRevision } from "./revisions.ts";
import { finishedModel, partsFile, stepText, tempFolder, useTempHome } from "./test-helpers.ts";
import { deleteVersion, listVersions, restoreVersion, saveVersion, setVersionNote, updateRevision } from "./versions.ts";

useTempHome();

let workspace: { id: string; path: string };
let root: string;
let paths: ModulePaths;
beforeEach(async () => {
  workspace = await createWorkspace(await tempFolder("newer"), "Line A");
  root = workspace.path;
  await addFullModule(root, "Infeed");
  paths = modulePaths(root, "infeed");
});

/** Every file a newer Kinemate may save in a format of its own, and what of the module doesn't show then. */
const FILES: [name: string, file: () => string, hidden: NewerPart[]][] = [
  ["module.json", () => paths.file, []],
  ["lock.json", () => paths.lock, []],
  ["current.json", () => paths.current, []],
  ["motion.json", () => paths.motion, ["motion"]],
  ["look.json", () => paths.look, ["look"]],
  ["placement.json", () => paths.placement, ["placement"]],
  ["the newest STEP file's revision.json", () => paths.revision("rev02").file, []],
  ["the newest proposal", () => paths.proposal("p001").file, ["draft"]],
  ["the newest version", () => paths.version("v001").file, ["versions"]],
  ["the newest version's note", () => paths.version("v001").note, []],
  ["the newest version's motion", () => paths.version("v001").motion, ["versions"]],
  ["the newest version's look", () => paths.version("v001").look, ["versions"]],
  ["the newest version's placement", () => paths.version("v001").placement, ["versions"]],
];

/** Every way to write into a module with its lock held. */
const WRITES: [name: string, write: (held: HeldLock) => Promise<unknown>][] = [
  ["the motion", (held) => saveMotion(held, { ...EMPTY_MOTION, target: 4 })],
  ["a change of the motion", (held) => changeMotion(held, [{ change: "target", target: 4 }])],
  ["an accepted proposal", (held) => acceptProposal(held, "p001")],
  ["the look", (held) => changeLook(held, () => ({ format: 1 }))],
  ["the placement", (held) => savePlacement(held, { format: 1, up: "z" })],
  ["the name", (held) => renameModule(held, "Infeed", "Outfeed")],
  ["a STEP file", (held) => importStep(held, { name: "c.step", body: Readable.from([stepText("c")]) })],
  ["the STEP file it is on", (held) => showRevision(held, "rev02")],
  ["an update to a new STEP file", (held) => updateRevision(held, "rev02", (machine) => machine)],
  ["a version", (held) => saveVersion(held)],
  ["a restored version", (held) => restoreVersion(held, "v001")],
  ["a version's note", (held) => setVersionNote(held, "v001", "Mine")],
  ["no note", (held) => setVersionNote(held, "v001", null)],
  ["a version away", (held) => deleteVersion(held, "v001")],
  ["a proposal", async (held) => saveProposal(held, JSON.parse(proposal))],
  ["a parts list", (held) => publishCache(held, "rev01", "parts", partsFile("a".repeat(64), 1))],
  ["a checked parts list", (held) => publishCache(held, "rev01", "parts", partsFile("a".repeat(64), 1), { checked: true })],
  ["a 3D model", async (held) => publishModel(held, "rev02", await finishedModel("a".repeat(64)))],
  ["a job's folder", (held) => makeJobFolder(held, "rev01")],
  ["the whole module away", (held) => deleteModule(held)],
];
/** The proposal of the module, as a run of Kinora's hands one in. */
let proposal: string;
beforeEach(async () => {
  proposal = await readFile(paths.proposal("p001").file, "utf8");
});

const codeOf = (work: Promise<unknown>) =>
  work.then(
    () => "saved",
    (error: unknown) => (error instanceof KinemateError ? error.code : String(error)),
  );

describe("a module a newer Kinemate saved a file of", () => {
  it.each(FILES)("is known by %s, and nobody can start building it", async (_, file, hidden) => {
    expect(await newerIn(root, "infeed")).toBeNull();
    await saveNewer(file());
    const before = await contents(root);

    expect(await newerIn(root, "infeed")).toEqual({ hidden });
    expect(await codeOf(takeLock(root, "infeed"))).toBe("NEWER_MODULE");
    expect(await codeOf(takeOver(root, "infeed", { kind: "unknown-stale", lock: { token: "broken" }, claim: 0 }))).toBe("NEWER_MODULE");
    expect(await contents(root)).toEqual(before);
  });

  it.each(FILES)("keeps every file as it is when %s comes while you build, whatever you save", async (_, file) => {
    const held = await takeLock(root, "infeed");
    await saveNewer(file());
    const before = await contents(root);
    for (const [what, write] of WRITES) expect([what, await codeOf(write(held))]).toEqual([what, expect.stringMatching(/^NEWER_(MODULE|FORMAT)$/)]);
    expect(await contents(root)).toEqual(before);
  });

  // Without this, a write that fails for a reason of its own would pass the test above.
  it.each(WRITES)("is the only reason: %s saves in a module whose files are all known", async (_, write) => {
    expect(await codeOf(write(await takeLock(root, "infeed")))).toBe("saved");
  });

  it("lets you save nothing when its newest version or file is newer, and an older one tells nothing", async () => {
    const held = await takeLock(root, "infeed");
    await changeLook(held, () => ({ format: 1 }));
    await saveVersion(held);
    await releaseLock(held);
    await saveNewer(paths.version("v001").file);
    expect(await newerIn(root, "infeed")).toBeNull();
    await saveNewer(paths.version("v002").file);
    expect(await newerIn(root, "infeed")).toEqual({ hidden: ["versions"] });
  });

  it("is on the list with what doesn't show, or by its folder when nothing can be read", async () => {
    await saveNewer(paths.motion);
    expect((await listModules(root)).modules).toEqual([expect.objectContaining({ id: "infeed", newer: { hidden: ["motion"] } })]);
    for (const file of [paths.file, paths.current, paths.revision("rev02").file]) {
      const known = await readFile(file, "utf8");
      await saveNewer(file);
      expect(await listModules(root)).toEqual({ modules: [], broken: [{ folder: "infeed", problem: expect.stringContaining("Update Kinemate"), newer: true }] });
      await writeFile(file, known);
    }
  });

  it("never goes out as a shared file, because a part of it could be missing", async () => {
    expect(await codeOf(openMachine(root, "infeed", null, "model.glb"))).toBe("saved");
    await saveNewer(paths.look, { readableFrom: 1 });
    expect(await codeOf(openMachine(root, "infeed", null, "model.glb"))).toBe("NEWER_MODULE");
    expect(await codeOf(openMachine(root, "infeed", "v001", "model.glb"))).toBe("NEWER_MODULE");
  });

  it("still lists the proposals and versions this Kinemate can read", async () => {
    const held = await takeLock(root, "infeed");
    await saveProposal(held, JSON.parse(proposal));
    await releaseLock(held);
    await saveNewer(paths.proposal("p002").file);
    expect((await listProposals(root, "infeed")).map(({ id }) => id)).toEqual(["p001"]);
    expect(await codeOf(readNewestProposal(root, "infeed"))).toBe("NEWER_FORMAT");
    await saveNewer(paths.motion);
    expect((await listVersions(root, "infeed")).map(({ id }) => id)).toEqual(["v001"]);
    expect(await listRevisions(root, "infeed")).toHaveLength(2);
  });
});

describe("a file of a newer Kinemate", () => {
  const read = () => readJson(paths.placement, PlacementFile);

  it("shows without what is new in it when it says this Kinemate reads it right, and the module still can't be changed", async () => {
    await saveNewer(paths.placement, { format: 7, readableFrom: 1, tilt: 3 });
    expect(await read()).toEqual({ format: 1, up: "y" });
    expect(await readPlacement(root, "infeed")).toEqual({ format: 1, up: "y" });
    expect(await newerIn(root, "infeed")).toEqual({ hidden: [] });
    expect(await codeOf(takeLock(root, "infeed"))).toBe("NEWER_MODULE");
  });

  it.each([
    ["says nothing", {}],
    ["can be read only from a format this one doesn't know", { readableFrom: 2 }],
    ["names no format at all", { readableFrom: 0 }],
    ["names half a format", { readableFrom: 0.5 }],
    ["names a format in words", { readableFrom: "1" }],
    ["names one higher than its own", { readableFrom: 8 }],
    ["has null there", { readableFrom: null }],
  ])("doesn't show when it %s", async (_, says) => {
    await saveNewer(paths.placement, { format: 7, ...says });
    expect(await codeOf(read())).toBe("NEWER_FORMAT");
    expect(await newerIn(root, "infeed")).toEqual({ hidden: ["placement"] });
  });

  it("doesn't show when it says this Kinemate reads it, but its shape is another one", async () => {
    // Whoever raised the format got `readableFrom` wrong. The shape is checked all the same.
    await saveNewer(paths.placement, { format: 7, readableFrom: 1, up: { axis: "y" } });
    expect(await codeOf(read())).toBe("NEWER_FORMAT");
    expect(await newerIn(root, "infeed")).toEqual({ hidden: ["placement"] });

    const motion = JSON.parse(await readFile(paths.motion, "utf8"));
    await saveNewer(paths.motion, { readableFrom: 1, steps: motion.steps.map((step: object) => ({ ...step, start: { signal: "part-here" } })) });
    expect(motion.steps.length).toBeGreaterThan(0);
    expect(await codeOf(readMotion(root, "infeed"))).toBe("NEWER_FORMAT");
    expect(await newerIn(root, "infeed")).toEqual({ hidden: ["motion", "placement"] });
  });

  it("is known also when its format isn't the first thing in it", async () => {
    await writeFile(paths.look, JSON.stringify({ views: [{ name: "x".repeat(500) }], format: 3 }));
    expect(await newerIn(root, "infeed")).toEqual({ hidden: ["look"] });
  });

  it.each([
    ["cut off", '{ "format": 1, "up"'],
    ["empty", ""],
    ["no object", "[1, 2]"],
    ["without a format", '{ "up": "y" }'],
    ["with a format in words", '{ "format": "2", "up": "y" }'],
    ["of a lower format", '{ "format": 0, "up": "y" }'],
  ])("is no damaged one: %s stays damaged", async (_, text) => {
    await writeFile(paths.placement, text);
    expect(await codeOf(read())).toBe("INVALID_FILE");
    expect(await newerIn(root, "infeed")).toBeNull();
    await releaseLock(await takeLock(root, "infeed"));
  });

  it("is never written over, by whoever writes", async () => {
    await saveNewer(paths.placement);
    const before = await contents(root);
    expect(await codeOf(writeJsonSafely(paths.placement, PlacementFile, { format: 1 }))).toBe("NEWER_FORMAT");
    expect(await contents(root)).toEqual(before);
  });
});

describe("a builder whose module gets a newer file", () => {
  const beats: { stop(): Promise<void> }[] = [];
  afterEach(() => Promise.all(beats.splice(0).map((beat) => beat.stop())));
  const lockFiles = async () => Object.keys(await contents(paths.root)).filter((name) => /^(lock\.json|lock-beats\/|cache\/rev01\/r\d+\/\.job)/.test(name) && name !== "lock-beats/");

  it("lets the lock go at the next beat, so a newer Kinemate can build at once", async () => {
    const before = await contents(root);
    const held = await takeLock(root, "infeed");
    beats.push(startHeartbeat(held, { beatEvery: 5, staleAfter: 1000 }));
    const folder = await makeJobFolder(held, "rev01");
    beats.push(startJobBeat(held, folder, "process", 5));
    await expect.poll(() => contents(folder)).toHaveProperty("job.json");
    await saveNewer(paths.motion);

    await expect.poll(async () => (await contents(paths.root))["lock.json"]).toBeUndefined();
    const job = await readFile(path.join(folder, "job.json"), "utf8");
    await sleep(50);
    expect(await readFile(path.join(folder, "job.json"), "utf8")).toBe(job);
    await rm(folder, { recursive: true });
    const { ["modules/infeed/motion.json"]: _, ...rest } = before;
    expect(await contents(root)).toMatchObject(rest);
    expect(await lockFiles()).toEqual([]);
  });

  it("knows a lock only a newer Kinemate can read as someone else's, and leaves no file of its own beside it", async () => {
    const held = await takeLock(root, "infeed");
    await writeFile(paths.lock, JSON.stringify({ format: 2, holders: [] }));
    const before = await contents(root);
    expect(await lockStanding(held)).toBe("lost");
    await releaseLock(held);
    expect(await contents(root)).toEqual(before);
  });
});

describe("the parts and the 3D model of a newer recipe", () => {
  const newRecipe = async () => {
    const [own, newer] = [CACHE_RECIPE, CACHE_RECIPE + 1].map((recipe) => paths.revisionCache("rev01", recipe));
    await rename(path.dirname(own.parts), path.dirname(newer.parts));
    for (const file of [newer.parts, newer.tree, path.join(newer.modelFolder, "model.json")]) {
      await writeFile(file, JSON.stringify({ ...JSON.parse(await readFile(file, "utf8")), recipe: CACHE_RECIPE + 1 }));
    }
    return newer;
  };

  it("show in a module only a newer Kinemate may change, because nobody can make this one's again", async () => {
    await newRecipe();
    await saveNewer(paths.look, { readableFrom: 1 });
    expect((await readCache(root, "infeed", "rev01", "parts"))?.parts).toHaveLength(2);
    expect(await readCacheText(root, "infeed", "rev01", "tree")).not.toBeNull();
    expect(await readPartCounts(root, "infeed", "rev01")).toMatchObject({ placed: 2 });
    const file = await openModelFile(root, "infeed", "rev01", "model.glb");
    expect(await new Response(file!.stream).text()).toBe("g");
  });

  it("don't show while the module is known: then this Kinemate makes its own", async () => {
    await newRecipe();
    expect(await readCache(root, "infeed", "rev01", "parts")).toBeNull();
    expect(await readPartCounts(root, "infeed", "rev01")).toBeNull();
  });

  it("count as missing when only a newer Kinemate can read them, so the rest of the module still shows", async () => {
    const { parts, tree } = await newRecipe();
    await saveNewer(paths.look, { readableFrom: 1 });
    await saveNewer(parts);
    await saveNewer(tree);
    expect(await readCache(root, "infeed", "rev01", "parts")).toBeNull();
    expect(await readCacheText(root, "infeed", "rev01", "tree")).toBeNull();
    expect(await readPartCounts(root, "infeed", "rev01")).toBeNull();
    expect(await readCache(root, "infeed", "rev01", "model")).not.toBeNull();
  });

});

describe("a workspace with something of a newer Kinemate", () => {
  it("keeps its workspace.json, whatever you do", async () => {
    await saveNewer(workspacePaths(root).file, { readableFrom: 1, floor: 3 });
    const before = await contents(root);
    expect((await readJson(workspacePaths(root).file, WorkspaceFile))?.name).toBe("Line A");
    expect(await codeOf(addModule(root, "Outfeed"))).toBe("NEWER_FORMAT");
    expect(await codeOf(renameWorkspace(workspace.id, "Line A", "Line B"))).toBe("NEWER_FORMAT");
    expect(await codeOf(deleteWorkspace(root, workspace.id))).toBe("NEWER_FORMAT");
    expect(await contents(root)).toEqual(before);
  });

  it("isn't deleted while a newer Kinemate saved one of its modules, also one that can't be read", async () => {
    await mkdir(path.join(paths.root, "..", "gripper"));
    await saveNewer(modulePaths(root, "gripper").file);
    const before = await contents(root);
    expect(await codeOf(deleteWorkspace(root, workspace.id, { permanent: true }))).toBe("NEWER_MODULE");
    expect(await contents(root)).toEqual(before);
    // The other modules are this Kinemate's own, and go on as before.
    await changeLook(await takeLock(root, "infeed"), () => ({ format: 1 }));
    expect(await readLook(root, "infeed")).toEqual({ format: 1 });
  });
});
