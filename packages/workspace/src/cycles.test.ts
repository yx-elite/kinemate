import { randomUUID } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { CurrentFile, type CyclesFile, cycleOf, forCycle, motionStamp, type MotionChange } from "@kinemate/schema";
import { beforeEach, describe, expect, it } from "vitest";
import { addFullModule } from "../test/full-module.ts";
import { cyclesIn, saveThreeCycles } from "../test/three-cycles.ts";
import { checkpointNow, readCheckpoint, saveCheckpoint, switchToCheckpoint } from "./checkpoints.ts";
import { createWorkspace } from "./create-workspace.ts";
import { CycleNotFoundError, MotionChangedError, MotionChangeError } from "./errors.ts";
import type { HeldLock } from "./lock/lock.ts";
import { releaseLock, takeLock } from "./lock/take-lock.ts";
import { changeLook } from "./look.ts";
import { readMachine } from "./machine.ts";
import { acceptProposal, changeMotion, readCycles, readMotion, saveMotion } from "./motion.ts";
import { modulePaths } from "./paths.ts";
import { savePlacement } from "./placement.ts";
import { readNewestProposal, saveProposal } from "./proposals.ts";
import { showRevision } from "./revisions.ts";
import { tempFolder, useTempHome } from "./test-helpers.ts";
import { deleteVersion, restoreVersion, saveVersion, setVersionNote, updateRevision } from "./versions.ts";

// A machine with three cycles. Whatever changes one of them, the other two are the same to the byte.

useTempHome();

let root: string;
let held: HeldLock;
let was: Record<string, string>;
let three: CyclesFile;
const files = () => modulePaths(root, "infeed");
const text = () => readFile(files().motion, "utf8");

beforeEach(async () => {
  root = (await createWorkspace(await tempFolder("cycles"), "Line")).path;
  await addFullModule(root, "Infeed");
  three = await saveThreeCycles(files().motion);
  was = await cyclesIn(files().motion);
  held = await takeLock(root, "infeed");
});

/** Hands in what p001 found as a proposal for `cycle`, and gives its id. */
const forAnother = async (cycle: string) => saveProposal(held, { ...JSON.parse(await readFile(files().proposal("p001").file, "utf8")), ...forCycle(cycle) });
const target: MotionChange[] = [{ change: "target", target: 4 }];
const both = (id: string) => ({ cycle: id, madeOn: motionStamp(cycleOf(three, id)!) });

describe("a change of one cycle", () => {
  const ways: [string, (cycle: string) => Promise<unknown>][] = [
    ["a change on the timeline", (cycle) => changeMotion(held, target, both(cycle))],
    ["one of Kinora's, on the file as it is", (cycle) => changeMotion(held, target, { cycle })],
    ["a whole motion", (cycle) => saveMotion(held, { ...cycleOf(three, cycle)!, steps: [] }, both(cycle))],
    ["a proposal", async (cycle) => { await saveMotion(held, { ...cycleOf(three, cycle)!, steps: [], target: 5 }, { cycle }); await acceptProposal(held, cycle === "c1" ? "p001" : await forAnother(cycle)); }],
  ];
  for (const [name, way] of ways)
    it.each(["c1", "c2", "c3"])(`leaves the other two as they are: ${name} of %s`, async (cycle) => {
      await way(cycle);
      const now = await cyclesIn(files().motion);
      expect(Object.keys(now)).toEqual(Object.keys(was));
      expect(now[cycle]).not.toBe(was[cycle]);
      expect({ ...now, [cycle]: "" }).toEqual({ ...was, [cycle]: "" });
      // What the rest of the app reads is that cycle, as it was saved.
      expect(await readMotion(root, "infeed", cycle)).toEqual(cycleOf((await readCycles(root, "infeed"))!, cycle));
    });

  it("is the main cycle's when it names none", async () => {
    expect((await changeMotion(held, target)).target).toBe(4);
    expect(await cyclesIn(files().motion)).toMatchObject({ c2: was.c2, c3: was.c3 });
    expect(JSON.parse((await cyclesIn(files().motion)).c1!)).toMatchObject({ name: "Normal", target: 4 });
  });

  it("is undone to the byte", async () => {
    const before = await text();
    await changeMotion(held, target, { cycle: "c3" });
    await changeMotion(held, [{ change: "target", target: null }], { cycle: "c3" });
    expect(await text()).toBe(before);
  });

  it("doesn't wait for a page that shows another one, and is refused on an older copy of its own", async () => {
    await changeMotion(held, target, both("c1"));
    await changeMotion(held, target, both("c2"));
    const before = await text();
    await expect(changeMotion(held, target, both("c2"))).rejects.toBeInstanceOf(MotionChangedError);
    expect(await text()).toBe(before);
  });

  it("writes nothing for a cycle that isn't there, or when another cycle needs what it takes away", async () => {
    const before = await text();
    await expect(readMotion(root, "infeed", "c9")).rejects.toBeInstanceOf(CycleNotFoundError);
    await expect(changeMotion(held, target, { cycle: "c9" })).rejects.toBeInstanceOf(CycleNotFoundError);
    const { belts: _, ...rest } = cycleOf(three, "c1")!;
    await expect(saveMotion(held, { ...rest, belts: [], steps: [] })).rejects.toBeInstanceOf(MotionChangeError);
    expect(await text()).toBe(before);
  });
});

describe("the whole machine", () => {
  it("keeps every cycle through a save, a restore, and back", async () => {
    const saved = await saveVersion(held, "Three cycles");
    await changeMotion(held, target, { cycle: "c2" });
    const changed = await text();
    const { before } = await restoreVersion(held, saved.version.id);
    expect(await cyclesIn(files().motion)).toEqual(was);
    await restoreVersion(held, before.version.id);
    expect(await text()).toBe(changed);
  });

  it("keeps them in a version when it goes back to one from before there were several", async () => {
    const { before } = await restoreVersion(held, "v001");
    expect(JSON.parse(await text())).toMatchObject({ format: 1 });
    expect(await cyclesIn(files().version(before.version.id).motion)).toEqual(was);
    await restoreVersion(held, before.version.id);
    expect(await cyclesIn(files().motion)).toEqual(was);
  });

  it("keeps them through an update, and through a switch back to a point of a chat", async () => {
    const chat = { workspaceId: randomUUID(), moduleId: "infeed", id: randomUUID() };
    const point = await saveCheckpoint(held, chat);
    await changeMotion(held, target, { cycle: "c3" });
    await switchToCheckpoint(held, point, await readCheckpoint(chat, point), "mark");
    expect(await cyclesIn(files().motion)).toEqual(was);
    await updateRevision(held, "rev02", (machine) => machine);
    expect(await cyclesIn(files().motion)).toEqual(was);
  });

  it("lets the drafts that waited in two cycles wait again, each in its own", async () => {
    const chat = { workspaceId: randomUUID(), moduleId: "infeed", id: randomUUID() };
    const [second, third] = [await forAnother("c2"), await forAnother("c3")];
    const point = await saveCheckpoint(held, chat);
    expect(point).toMatchObject({ drafts: { c2: second, c3: third } });
    expect(point).not.toHaveProperty("draft");
    await acceptProposal(held, second);
    await switchToCheckpoint(held, point, await readCheckpoint(chat, point), "mark");
    expect((await checkpointNow(root, "infeed")).point).toEqual(point);
    expect(await readNewestProposal(root, "infeed", "c2")).toMatchObject({ cycle: "c2", copyOf: second });
  });

  it("keeps them when it stopped halfway: the file that holds all of it has them, in format 2", async () => {
    const { format: _, ...current } = CurrentFile.parse(JSON.parse(await readFile(files().current, "utf8")));
    const machine = await readMachine(files());
    await writeFile(files().current, JSON.stringify({ format: 2, ...current, machine: { ...machine, motion: three } }));
    await writeFile(files().motion, "{");
    expect(await readCycles(root, "infeed")).toEqual(three);
    await changeMotion(held, target);
    expect(await cyclesIn(files().motion)).toMatchObject({ c2: was.c2, c3: was.c3 });
    expect(JSON.parse(await readFile(files().current, "utf8"))).toMatchObject({ format: 1 });
  });

  it("touches none of them with anything else", async () => {
    const before = await text();
    await changeLook(held, (look) => ({ ...look, quality: { preset: "ultra" } }));
    await savePlacement(held, { format: 1, up: "z" });
    await setVersionNote(held, "v001", "Mine");
    await deleteVersion(held, "v001");
    await showRevision(held, "rev02");
    await showRevision(held, "rev01");
    await releaseLock(held);
    held = await takeLock(root, "infeed");
    expect(await text()).toBe(before);
  });
});
