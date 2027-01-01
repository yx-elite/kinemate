import { randomUUID } from "node:crypto";
import { cp, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { EMPTY_MOTION, type UsageLine } from "@kinemate/schema";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { addModule } from "./add-module.ts";
import { readChat, readModuleChat, startChat } from "./chats.ts";
import { createWorkspace } from "./create-workspace.ts";
import { LockLostError, NoSourceRevisionError, PartListMissingError } from "./errors.ts";
import type { HeldLock } from "./lock/lock.ts";
import { releaseLock, takeLock } from "./lock/take-lock.ts";
import { openWorkspace } from "./open-workspace.ts";
import { localRunsFolder, modulePaths } from "./paths.ts";
import { savePlacement } from "./placement.ts";
import { importStep } from "./revisions.ts";
import { closeLeftoverRuns, makeRunFolder, noteRun, runInputs } from "./run-folders.ts";
import { leftByCrash, stepText, tempFolder, useTempHome } from "./test-helpers.ts";
import { usageSummary } from "./usage.ts";

/** The path Windows can't delete now, as while a virus scanner reads it. */
const disk = vi.hoisted(() => ({ stuck: "" }));
vi.mock("node:fs/promises", async (original) => {
  const real = await original<typeof import("node:fs/promises")>();
  const rm: typeof real.rm = async (target, options) => {
    if (disk.stuck && disk.stuck === String(target)) throw Object.assign(new Error("busy"), { code: "EBUSY" });
    return real.rm(target, options);
  };
  return { ...real, rm };
});

useTempHome();

let root: string;
let workspace: string;
let held: HeldLock;

beforeEach(async () => {
  const made = await createWorkspace(await tempFolder("runs"), "Line A");
  root = made.path;
  workspace = made.id;
  await addModule(root, "Infeed");
  held = await takeLock(root, "infeed");
});

/** Imports a STEP file and, unless `listed` is false, makes its part list as the worker would. */
async function imported({ listed = true } = {}) {
  const { revision } = await importStep(held, { name: "line.stp", body: Readable.from([stepText("a")]) });
  const cache = modulePaths(root, "infeed").revisionCache(revision.id);
  if (listed) {
    await mkdir(cache.folder, { recursive: true });
    await Promise.all([writeFile(cache.tree, "{}"), writeFile(cache.parts, "{}")]);
  }
  return { revision, cache };
}

describe("runInputs", () => {
  it("gives the names, the newest STEP file's part list, the up axis the builder chose and the front that goes with it", async () => {
    const { revision, cache } = await imported();
    await savePlacement(held, { format: 1, up: "y" });

    expect(await runInputs(held)).toEqual({
      workspace: { id: workspace, name: "Line A" },
      module: { id: "infeed", name: "Infeed" },
      moduleMadeAt: expect.any(String),
      revision: revision.id,
      sha256: revision.sha256,
      recipe: expect.any(Number),
      up: "y",
      front: "+z",
      tree: cache.tree,
      parts: cache.parts,
      motion: modulePaths(root, "infeed").motion,
      proposals: modulePaths(root, "infeed").proposals,
    });
  });

  it("fails before the first import, and while the part list isn't made yet", async () => {
    await expect(runInputs(held)).rejects.toBeInstanceOf(NoSourceRevisionError);
    await imported({ listed: false });
    await expect(runInputs(held)).rejects.toBeInstanceOf(PartListMissingError);
  });

  it("finishes a switch that stopped halfway first, as the tool box reads the module's own files, and no run starts when that can't be", async () => {
    const { revision } = await imported();
    const { current, motion } = modulePaths(root, "infeed");
    const machine = { motion: { ...EMPTY_MOTION, target: 9 }, look: { format: 1 }, placement: { format: 1, up: "y" } };
    const stopped = () => writeFile(current, JSON.stringify({ format: 1, revision: revision.id, newest: revision.id, machine }));

    await stopped();
    expect(await runInputs(held)).toMatchObject({ motion, up: "y" });
    expect(JSON.parse(await readFile(motion, "utf8"))).toEqual(machine.motion);
    expect(await readFile(current, "utf8")).not.toContain("machine");

    await stopped();
    await releaseLock(held);
    await takeLock(root, "infeed", { user: "Engineer B", computer: "Computer B" });
    await expect(runInputs(held)).rejects.toBeInstanceOf(LockLostError);
  });
});

it("keeps the chats of a copied workspace apart from the first one's", async () => {
  await imported();
  const copy = `${root.slice(0, -".kinemate".length)} backup.kinemate`;
  await cp(root, copy, { recursive: true });
  const { id } = await openWorkspace(copy);
  const chatOn = async (folder: string, hint: string) => {
    const { workspace, module, revision } = await runInputs({ ...held, root: folder });
    await startChat(workspace.id, module.id, randomUUID(), { format: 1, startedAt: new Date().toISOString(), workspace, module, revision, hint, find: true, adapter: "claude-code" });
    return workspace.id;
  };
  // The id each page has in its address, which is how it asks for its chats.
  expect(await chatOn(root, "on the first one")).toBe(workspace);
  expect(await readModuleChat(copy, "infeed")).toBeUndefined();
  expect(await chatOn(copy, "on the copy")).toBe(id);
  expect((await readModuleChat(root, "infeed"))?.head.hint).toBe("on the first one");
  expect((await readModuleChat(copy, "infeed"))?.head.hint).toBe("on the copy");
});

describe("run folders", () => {
  it("looks at a revision that waits, as the machine will stand there, when a run asks about it", async () => {
    await imported();
    const { revision } = await importStep(held, { name: "line-b.stp", body: Readable.from([stepText("b")]) }, undefined, { waits: true });
    const { folder, tree, parts } = modulePaths(root, "infeed").revisionCache(revision.id);
    await mkdir(folder, { recursive: true });
    await Promise.all([writeFile(tree, "{}"), writeFile(parts, "{}")]);

    expect(await runInputs(held)).toMatchObject({ revision: "rev01" });
    expect(await runInputs(held, { revision: "rev02", placement: { format: 1, up: "y" } })).toMatchObject({ revision: "rev02", sha256: revision.sha256, up: "y", tree, parts });
  });

  it("holds the tool box's request.json, on this computer's own disk", async () => {
    const { folder, request } = await makeRunFolder({ tree: "/t/tree.json", parts: "/t/parts.json", up: "z", front: "-y", answerWithin: 1800, motion: "/m/motion.json", proposals: "/m/proposals" });

    expect(path.dirname(folder)).toBe(localRunsFolder());
    expect(JSON.parse(await readFile(path.join(folder, "request.json"), "utf8"))).toEqual(request);
    expect(request).toEqual({
      format: 1,
      tree: "/t/tree.json",
      parts: "/t/parts.json",
      up: "z",
      front: "-y",
      questions: path.join(folder, "questions"),
      proposal: path.join(folder, "proposal.json"),
      beat: path.join(folder, "beat"),
      check: path.join(folder, "check.txt"),
      tour: path.join(folder, "tour.txt"),
      camera: path.join(folder, "camera.json"),
      answerWithin: 1800,
      motion: "/m/motion.json",
      proposals: "/m/proposals",
      mark: expect.stringMatching(/^[0-9a-f]{12}$/),
    });
  });

  it("has a mark of its own in each run folder, but none for a run that only answers one question", async () => {
    const inputs = { tree: "t", parts: "p", up: "z", answerWithin: 60 } as const;
    const [one, other, question] = [await makeRunFolder(inputs), await makeRunFolder(inputs), await makeRunFolder({ ...inputs, asks: "question" })];
    expect(one.request.mark).not.toBe(other.request.mark);
    expect(question.request).not.toHaveProperty("mark");
  });

  it("ends the runs the app closed in the middle of: the usage line, the end of its chat, and its folder gone", async () => {
    const run = randomUUID();
    const chat = await startChat(workspace, "infeed", run, {
      format: 1,
      startedAt: "2026-12-16T10:00:00.000Z",
      workspace: { id: workspace, name: "Line A" },
      module: { id: "infeed", name: "Infeed" },
      revision: "rev01",
      hint: "",
      find: true,
      adapter: "claude-code",
      model: "claude-opus-5-5",
    });
    await chat.add({ type: "text", text: "Looking." });
    const tokens = { in: 10, out: 200, cacheRead: 2000, cacheWrite: 500 };
    const usage: UsageLine = {
      format: 1,
      at: "2026-12-16T10:00:30.000Z",
      workspace: { id: workspace, name: "Line A" },
      module: { id: "infeed", name: "Infeed" },
      adapter: "claude-code",
      model: "claude-opus-5-5",
      tokens,
      usd: 0.12,
      usdExact: false,
      models: { "claude-opus-5-5": tokens },
      seconds: 30,
      ended: "app-closed",
    };
    const { folder } = await makeRunFolder({ tree: "t", parts: "p", up: "z", answerWithin: 1800 });
    await noteRun(folder, { format: 1, chat: { workspace, module: "infeed", run }, usage });
    // A question of the compare page has no chat, only what it cost.
    const question = { ...usage, usd: 0.05, asked: "How far does it travel now?" };
    await noteRun((await makeRunFolder({ tree: "t", parts: "p", up: "z", answerWithin: 60, asks: "question" })).folder, { format: 1, usage: question });
    // A folder from a run that ended before it wrote its first note.
    await makeRunFolder({ tree: "t", parts: "p", up: "z", answerWithin: 1800 });
    const own = await readdir(localRunsFolder());
    for (const name of own) await leftByCrash(path.join(localRunsFolder(), name));
    // One from a Kinemate whose folders didn't say yet which helper made them.
    await mkdir(path.join(localRunsFolder(), "run-a1B2c3"));

    const now = new Date("2026-12-16T11:00:00.000Z");
    await closeLeftoverRuns(now);

    expect(await readdir(localRunsFolder())).toEqual(own);
    const { recent } = await usageSummary(now);
    expect(recent).toHaveLength(2);
    expect(recent).toEqual(expect.arrayContaining([usage, question].map((line) => ({ ...line, at: now.toISOString() }))));
    expect((await readChat(workspace, "infeed", run)).events.at(-1)).toEqual({ type: "end", end: "app-closed", seconds: 30, tokens, usd: 0.12, usdExact: false });
  });

  it.each(["", "note.json"])("closes the other runs when one can't be deleted yet, and counts each run once (stuck: the folder's %j)", async (name) => {
    const tokens = { in: 1, out: 1, cacheRead: 0, cacheWrite: 0 };
    const usage = (seconds: number): UsageLine => ({ format: 1, at: "2026-12-16T10:00:30.000Z", workspace: { id: workspace, name: "Line A" }, module: { id: "infeed", name: "Infeed" }, adapter: "claude-code", model: "claude-opus-5-5", tokens, usd: 1, usdExact: false, models: {}, seconds, ended: "app-closed" });
    for (const seconds of [1, 2, 3]) await noteRun((await makeRunFolder({ tree: "t", parts: "p", up: "z", answerWithin: 60 })).folder, { format: 1, usage: usage(seconds) });
    const own = await readdir(localRunsFolder());
    for (const folder of own) await leftByCrash(path.join(localRunsFolder(), folder));
    const left = async () => (await readdir(localRunsFolder())).filter((folder) => !own.includes(folder));
    const [stuck] = await left();
    const now = new Date("2026-12-16T11:00:00.000Z");
    const counted = async () => (await usageSummary(now)).recent.map(({ seconds }) => seconds).sort();

    disk.stuck = path.join(localRunsFolder(), stuck!, name);
    await closeLeftoverRuns(now);
    disk.stuck = "";
    expect(await left()).toEqual([stuck]);

    await closeLeftoverRuns(now);
    expect(await left()).toEqual([]);
    expect(await counted()).toEqual([1, 2, 3]);
  });
});
