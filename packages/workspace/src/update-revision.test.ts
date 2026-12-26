import type { PathLike } from "node:fs";
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { EMPTY_MOTION, type MotionFile, type ProposalFile } from "@kinemate/schema";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import type { Machine } from "./machine.ts";
import { stepText, tempFolder, useTempHome } from "./test-helpers.ts";

// An update changes a module's STEP file, motion, look and placement together. So this disk can stop at any
// change of a file, as in a crash, and it can let something else happen right after one, or right before one is
// read. It can also be busy with a file for the next few reads.
type Then = (file: string) => Promise<void> | undefined;
const calm = { left: Infinity, busy: { file: "", reads: 0 } };
const disk = vi.hoisted(() => ({ left: Infinity, after: undefined as Then | undefined, reading: undefined as Then | undefined, busy: { file: "", reads: 0 } }));
vi.mock("node:fs/promises", async (original) => {
  const real = await original<typeof import("node:fs/promises")>();
  const unlessStopped = async (work: () => Promise<void>) => {
    if (disk.left <= 0) throw Object.assign(new Error("EIO: the disk stopped"), { code: "EIO" });
    disk.left--;
    await work();
  };
  return {
    ...real,
    open: async (...args: Parameters<typeof real.open>) => {
      const file = path.basename(String(args[0]));
      if (args[1] === "r" && file === disk.busy.file && disk.busy.reads-- > 0) throw Object.assign(new Error("EBUSY: the disk is busy"), { code: "EBUSY" });
      if (args[1] === "r") await disk.reading?.(file);
      return real.open(...args);
    },
    rm: (target: PathLike, options?: object) => unlessStopped(() => real.rm(target, options)),
    rename: async (from: PathLike, to: PathLike) => {
      await unlessStopped(() => real.rename(from, to));
      await disk.after?.(path.basename(String(to)));
    },
  };
});

const { BusyError, LockLostError, ModuleSwitchedError, RevisionNotFoundError } = await import("./errors.ts");
const { listHistory } = await import("./history.ts");
const { cleanLeftovers } = await import("./leftovers.ts");
const { releaseLock, takeLock } = await import("./lock/take-lock.ts");
const { readLook, changeLook } = await import("./look.ts");
const { readMachine, switchMark } = await import("./machine.ts");
const { acceptProposal, readMotion, saveMotion } = await import("./motion.ts");
const { modulePaths } = await import("./paths.ts");
const { readPlacement, savePlacement } = await import("./placement.ts");
const { listProposals, saveProposal } = await import("./proposals.ts");
const { currentRevision, importStep } = await import("./revisions.ts");
const { listVersions, restoreVersion, saveVersion, updateRevision } = await import("./versions.ts");

useTempHome();

type Held = Awaited<ReturnType<typeof takeLock>>;
let root: string;
let held: Held;
const before: Machine & { motion: MotionFile } = { motion: { ...EMPTY_MOTION, target: 4 }, look: { format: 1, views: [{ id: "v1", name: "Front", position: [1, 2, 3], target: [0, 0, 0] }] }, placement: { format: 1, up: "y", floor: 10 } };
const after: typeof before = { motion: { ...EMPTY_MOTION, target: 9 }, look: { format: 1 }, placement: { format: 1, up: "y", floor: 60 } };
const [old, updated] = [{ revision: "rev01", ...before }, { revision: "rev02", ...after }];

/** What anyone who opens the module finds. */
const opened = async () => {
  const [revision, motion, look, placement] = await Promise.all([currentRevision(root, "infeed"), readMotion(root, "infeed"), readLook(root, "infeed"), readPlacement(root, "infeed")]);
  return { revision, motion, look, placement };
};
/** The module's own files, as they are on the disk. */
const files = async () => {
  const { motion, look, placement, current } = modulePaths(root, "infeed");
  const [a, b, c, d] = await Promise.all([motion, look, placement, current].map((file) => readFile(file, "utf8").catch(() => "")));
  return { motion: a!, look: b!, placement: c!, current: d! };
};
const nextBuilder = async () => {
  await releaseLock(held);
  held = await takeLock(root, "infeed", { user: "Engineer B", computer: "Computer B" });
};
const importFile = (seed: string, options?: { waits?: boolean }) => importStep(held, { name: `${seed}.stp`, body: Readable.from([stepText(seed)]) }, undefined, options);

/** A module on rev01 with work on it, and rev02 there to look at. */
async function start() {
  root = await tempFolder("update");
  await mkdir(modulePaths(root, "infeed").source, { recursive: true });
  held = await takeLock(root, "infeed");
  await importFile("a");
  await saveMotion(held, before.motion);
  await changeLook(held, () => before.look);
  await savePlacement(held, before.placement);
  await importFile("b", { waits: true });
}
beforeEach(async () => {
  Object.assign(disk, calm, { after: undefined, reading: undefined });
  await start();
});

it("stays on its STEP file until the update, which changes everything and keeps the work from before", async () => {
  expect(await opened()).toEqual(old);
  const kept = await files();

  const result = await updateRevision(held, "rev02", (machine) => {
    expect(machine).toEqual(before);
    return after;
  });
  expect(result).toMatchObject({ kind: "saved", version: { id: "v001", revision: "rev01", note: "Before rev02" } });
  expect(await opened()).toEqual(updated);
  expect((await listHistory(root, "infeed")).events).toMatchObject([{ kind: "save", version: "v001" }]);

  // A restore brings it all back, to the letter, and the update after it needs no new version.
  await restoreVersion(held, "v001");
  expect(await opened()).toEqual(old);
  expect({ ...(await files()), current: "" }).toEqual({ ...kept, current: "" });
  expect(await updateRevision(held, "rev02", () => after)).toMatchObject({ kind: "same", version: { id: "v001" } });
  // The next file that doesn't wait takes over, as ever.
  await importFile("c");
  expect(await currentRevision(root, "infeed")).toBe("rev03");
});

it("is all there or not at all, wherever a crash stops it, and the next builder finishes what it began", { timeout: 30_000 }, async () => {
  // A crash in the middle of writing the history is told in the log.
  const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  onTestFinished(() => log.mockRestore());
  const found: string[] = [];
  for (let changes = 0; ; changes++) {
    disk.left = Infinity;
    if (changes > 0) await start();
    disk.left = changes;
    const said = await updateRevision(held, "rev02", () => after).then(() => "updated", () => "failed");
    const whole = disk.left > 0;
    disk.left = Infinity;

    const state = said === "updated" ? updated : old;
    expect([changes, await opened()]).toEqual([changes, state]);
    await nextBuilder();
    await cleanLeftovers(held);
    expect([changes, await opened()]).toEqual([changes, state]);
    const { current, ...own } = await files();
    expect([JSON.parse(own.motion), JSON.parse(own.look), JSON.parse(own.placement)]).toEqual([state.motion, state.look, state.placement]);
    expect(current).not.toContain("machine");
    // And work goes on from there.
    await saveMotion(held, { ...state.motion, target: 1 });
    expect(await opened()).toEqual({ ...state, motion: { ...state.motion, target: 1 } });
    found.push(said);
    if (whole) break;
  }
  // It stopped at least once before the switch, and at least once with each of the three files still to write.
  expect(found.filter((said) => said === "failed").length).toBeGreaterThan(0);
  expect(found.filter((said) => said === "updated").length).toBeGreaterThan(3);
});

it("a save after a switch that stopped halfway is never undone when the switch is finished", async () => {
  disk.after = async (file) => void (file === "current.json" && (disk.left = 0));
  await updateRevision(held, "rev02", () => after);
  Object.assign(disk, { left: Infinity, after: undefined });
  expect((await files()).current).toContain("machine");

  await savePlacement(held, { format: 1, up: "z" });
  await cleanLeftovers(held);
  expect(await opened()).toEqual({ ...updated, placement: { format: 1, up: "z" } });
});

it("changes nothing for someone who is no longer the builder, also when it happens halfway", async () => {
  const kept = await files();
  const first = held;
  disk.after = async (file) => void (file === "v001" && (await nextBuilder()));
  await expect(updateRevision(first, "rev02", () => after)).rejects.toBeInstanceOf(LockLostError);
  expect(await files()).toEqual(kept);
  expect(await opened()).toEqual(old);
  await expect(updateRevision(first, "rev02", () => after)).rejects.toBeInstanceOf(LockLostError);
  // The save from before is all that is left of it.
  expect((await listVersions(root, "infeed")).map(({ id }) => id)).toEqual(["v001"]);

  // Taken over right after the switch: it counts, and the new builder's helper finishes it.
  const second = held;
  disk.after = async (file) => {
    if (file !== "current.json") return;
    disk.after = undefined;
    await nextBuilder();
  };
  await updateRevision(second, "rev02", () => after);
  expect(await opened()).toEqual(updated);
  expect((await files()).motion).toEqual(kept.motion);
  await cleanLeftovers(held);
  expect(JSON.parse((await files()).motion)).toEqual(after.motion);
});

it("leaves everything as it was when the work can't be carried over, or the revision isn't there", async () => {
  const kept = await files();
  await expect(updateRevision(held, "rev02", () => { throw new Error("No."); })).rejects.toThrow("No.");
  await expect(updateRevision(held, "rev07", () => after)).rejects.toBeInstanceOf(RevisionNotFoundError);
  expect(await files()).toEqual(kept);
  expect(await listVersions(root, "infeed")).toEqual([]);
});

it("waits for a file the disk is busy with, and refuses while it stays so: never the wrong STEP file with this work", { timeout: 20_000 }, async () => {
  // The file the module is on is chosen in current.json, and the other one says in its revision.json that it waits.
  for (const file of ["revision.json", "current.json"]) {
    if (file === "current.json") await updateRevision(held, "rev02", () => after);
    const on = await currentRevision(root, "infeed");
    disk.busy = { file, reads: 2 };
    expect([file, await currentRevision(root, "infeed")]).toEqual([file, on]);

    await saveMotion(held, { ...before.motion, target: 7 });
    const kept = await listVersions(root, "infeed");
    disk.busy = { file, reads: Infinity };
    await expect(saveVersion(held)).rejects.toBeInstanceOf(BusyError);
    disk.busy = calm.busy;
    expect(await listVersions(root, "infeed")).toEqual(kept);
    expect(await saveVersion(held)).toMatchObject({ kind: "saved", version: { revision: on } });
  }
});

it("a reader gets the work from before a switch or from after it, never some of each", { timeout: 20_000 }, async () => {
  /** What a reader finds when the whole of `work` happens between two of its files. */
  const readDuring = async (work: () => Promise<unknown>) => {
    disk.reading = async (file) => {
      if (file !== "look.json") return;
      disk.reading = undefined;
      await work();
    };
    return readMachine(modulePaths(root, "infeed"));
  };
  expect(await readDuring(() => updateRevision(held, "rev02", () => after))).toEqual(after);
  expect(await readDuring(() => restoreVersion(held, "v001"))).toEqual(before);
  // Back to the same version again: the STEP file stays the same, and only the work changes.
  await saveMotion(held, after.motion);
  await changeLook(held, () => after.look);
  expect(await readDuring(() => restoreVersion(held, "v001"))).toEqual(before);
});

it("refuses a look or a placement from a page that shows the module as it was before a switch", { timeout: 20_000 }, async () => {
  const saves = async (on: string) => [await changeLook(held, () => before.look, on).then(() => "saved", (error: Error) => error), await savePlacement(held, before.placement, on).then(() => "saved", (error: Error) => error)];
  const refused = [expect.any(ModuleSwitchedError), expect.any(ModuleSwitchedError)];
  const first = await switchMark(root, "infeed");
  await updateRevision(held, "rev02", () => after);
  expect(await saves(first)).toEqual(refused);
  expect((await saves(first))[0]).toHaveProperty("message", "This module has changed to another version or STEP file. Reload the page to continue.");
  expect(await opened()).toEqual(updated);

  const second = await switchMark(root, "infeed");
  await restoreVersion(held, "v001");
  expect(await saves(second)).toEqual(refused);
  // The page reads the module again, and saves as ever.
  expect(await saves(await switchMark(root, "infeed"))).toEqual(["saved", "saved"]);
});

describe("a draft of Kinora's", () => {
  /** Hands in what a run found that began while the module was as `mark` says (`switchMark`). */
  const handIn = (mark: string) =>
    saveProposal(held, {
      format: 1,
      revision: "rev01",
      sha256: "a".repeat(64),
      recipe: 1,
      madeAt: "2026-12-26T10:00:00.000Z",
      madeBy: held.lock.builder,
      ...(mark && { mark }),
      run: { adapter: "claude-code", model: "claude-opus-5-5", usd: 0.3, usdExact: false, seconds: 50 },
      hint: "",
      proposal: { belts: [], groups: [], stations: [], cycle: [] },
      questions: [],
    } satisfies ProposalFile);
  const markNow = () => switchMark(root, "infeed");
  const drafts = async () => (await listProposals(root, "infeed")).filter(({ past }) => !past).map(({ id }) => id);

  it("waits on through a plain import, also of a file the module has already", async () => {
    await handIn(await markNow());
    await importFile("c");
    expect([await currentRevision(root, "infeed"), await drafts()]).toEqual(["rev03", ["p001"]]);
    await importFile("a");
    expect([await currentRevision(root, "infeed"), await drafts()]).toEqual(["rev01", ["p001"]]);
    expect((await acceptProposal(held, "p001")).fromProposal).toBe("p001");
    // The same after an update: only the next one ends it.
    await updateRevision(held, "rev02", () => after);
    await handIn(await markNow());
    await importFile("a");
    await importFile("d");
    expect(await drafts()).toEqual(["p002"]);
    expect((await acceptProposal(held, "p002")).fromProposal).toBe("p002");
  });

  it("ends with an update or a restore, whenever it comes in", async () => {
    const first = await markNow();
    await handIn(first);
    await updateRevision(held, "rev02", () => after);
    await handIn(first);
    expect(await drafts()).toEqual([]);
    for (const id of ["p001", "p002"]) await expect(acceptProposal(held, id)).rejects.toBeInstanceOf(ModuleSwitchedError);
    expect(await opened()).toEqual(updated);
    const second = await markNow();
    await handIn(second);
    expect(await drafts()).toEqual(["p003"]);

    await restoreVersion(held, "v001");
    await handIn(second);
    expect(await drafts()).toEqual([]);
    await handIn(await markNow());
    expect(await drafts()).toEqual(["p005"]);
    expect((await acceptProposal(held, "p005")).fromProposal).toBe("p005");
  });
});
