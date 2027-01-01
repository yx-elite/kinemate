import { readFileSync } from "node:fs";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { mergeProposal, motionStamp, Proposal, SavedMotion } from "@kinemate/schema";
import { beforeEach, describe, expect, it, vi } from "vitest";

const pause = vi.hoisted(() => ({ onTempMotion: null as (() => Promise<void>) | null }));
vi.mock("node:fs/promises", async (original) => {
  const fs = await original<typeof import("node:fs/promises")>();
  const writeFile: typeof fs.writeFile = async (file, data, options) => {
    await fs.writeFile(file, data, options);
    const run = pause.onTempMotion;
    if (run && String(file).includes("motion.json.") && String(file).endsWith(".tmp")) {
      pause.onTempMotion = null;
      await run();
    }
  };
  return { ...fs, writeFile };
});

const { InvalidFileError, LockLostError, MotionChangedError, MotionChangeError, ProposalNotFoundError } = await import("./errors.ts");
const { releaseLock, takeLock } = await import("./lock/take-lock.ts");
const { acceptProposal, changeMotion, readMotion, saveMotion } = await import("./motion.ts");
const { modulePaths } = await import("./paths.ts");
const { saveProposal } = await import("./proposals.ts");
const { tempFolder } = await import("./test-helpers.ts");

const proposal = Proposal.parse(JSON.parse(readFileSync(new URL("../../schema/test/proposal-problems.json", import.meta.url), "utf-8")).proposal);
const motion = mergeProposal(null, "p001", proposal);

let root: string;
beforeEach(async () => {
  pause.onTempMotion = null;
  root = await tempFolder("motion");
  await mkdir(modulePaths(root, "infeed").root, { recursive: true });
});

describe("motion.json", () => {
  it("reads as nothing until the builder saves one, and then keeps it", async () => {
    expect(await readMotion(root, "infeed")).toBeNull();
    const held = await takeLock(root, "infeed");
    await saveMotion(held, motion);
    expect(await readMotion(root, "infeed")).toEqual(motion);
  });

  it("writes nothing once someone took over", async () => {
    const held = await takeLock(root, "infeed");
    await releaseLock(held);
    await takeLock(root, "infeed", { user: "Engineer B", computer: "Computer B" });
    await expect(saveMotion(held, motion)).rejects.toBeInstanceOf(LockLostError);
    expect(await readMotion(root, "infeed")).toBeNull();
  });

  it("hands back a file whose steps wait for each other in a loop as an error a screen can show", async () => {
    const loop = structuredClone(motion);
    loop.steps[0].start = { after: "s3" };
    await writeFile(modulePaths(root, "infeed").motion, JSON.stringify(loop));
    await expect(readMotion(root, "infeed")).rejects.toBeInstanceOf(InvalidFileError);
  });

  it("accepts everything a proposal found, its draft cycle as Kinora's guesses, and refuses one that isn't there", async () => {
    const held = await takeLock(root, "infeed");
    const run = { adapter: "claude-code", model: "claude-opus-5-5", usd: 0.3, usdExact: false, seconds: 50 } as const;
    const id = await saveProposal(held, { format: 1, revision: "rev01", sha256: "a".repeat(64), recipe: 1, madeAt: "2026-12-12T10:00:00.000Z", madeBy: held.lock.builder, run, hint: "", proposal, questions: [] });
    const saved = await acceptProposal(held, id);
    expect(saved).toEqual(mergeProposal(null, id, proposal));
    expect(await readMotion(root, "infeed")).toEqual(saved);
    expect(saved.steps.every((step) => step.by === "kinora" && step.guess)).toBe(true);
    await expect(acceptProposal(held, "p999")).rejects.toBeInstanceOf(ProposalNotFoundError);
  });

  it("keeps approved steps and your own settings when you accept a newer proposal", async () => {
    const held = await takeLock(root, "infeed");
    const approved = { by: "Ada", at: "2026-12-13T09:00:00.000Z" };
    await saveMotion(held, { ...motion, steps: motion.steps.map((step, at) => (at === 1 ? { ...step, approved, profile: "air" as const } : step)) });
    const run = { adapter: "claude-code", model: "claude-opus-5-5", usd: 0.3, usdExact: false, seconds: 50 } as const;
    const cycle = proposal.cycle.map((step) => (step.id === "s2" ? { ...step, time: 9 } : step));
    const id = await saveProposal(held, { format: 1, revision: "rev01", sha256: "a".repeat(64), recipe: 1, madeAt: "2026-12-12T10:00:00.000Z", madeBy: held.lock.builder, run, hint: "", proposal: { ...proposal, cycle }, questions: [] });
    const saved = await acceptProposal(held, id);
    expect(saved.steps[1]).toMatchObject({ time: 0.3, approved, profile: "air" });
  });

  it("makes changes in one write, from nothing before an accept, and refuses, saving nothing, when steps would wait in a loop", async () => {
    const held = await takeLock(root, "infeed");
    const slower = { ...motion.steps[2], time: 2, by: "you" as const, guess: undefined };
    await expect(changeMotion(held, [{ change: "step", step: slower }])).rejects.toBeInstanceOf(MotionChangeError);
    const first = await changeMotion(held, [{ change: "found", belts: motion.belts, groups: motion.groups, stations: motion.stations }, { change: "add", step: motion.steps[0] }]);
    expect(first.steps).toEqual([motion.steps[0]]);
    await saveMotion(held, motion);
    const saved = await changeMotion(held, [{ change: "step", step: slower }, { change: "target", target: 4 }]);
    expect(await readMotion(root, "infeed")).toEqual(saved);
    expect(saved.steps[2]).toEqual(slower);
    const loop = { ...motion.steps[0], start: { after: "s3" } };
    await expect(changeMotion(held, [{ change: "step", step: loop }])).rejects.toThrow(/in a loop/);
    await expect(changeMotion(held, [{ change: "step", step: { ...slower, id: "s9" } }])).rejects.toThrow(/no step "s9"/);
    expect(await readMotion(root, "infeed")).toEqual(saved);
  });

  it("refuses a change made on an older copy of the file, saving nothing, as from a window that missed another's change", async () => {
    const held = await takeLock(root, "infeed");
    const old = motionStamp(null);
    await saveMotion(held, motion);
    const target = { change: "target", target: 4 } as const;
    await expect(changeMotion(held, [target], { madeOn: old })).rejects.toBeInstanceOf(MotionChangedError);
    const run = { adapter: "claude-code", model: "claude-opus-5-5", usd: 0.3, usdExact: false, seconds: 50 } as const;
    const id = await saveProposal(held, { format: 1, revision: "rev01", sha256: "a".repeat(64), recipe: 1, madeAt: "2026-12-12T10:00:00.000Z", madeBy: held.lock.builder, run, hint: "", proposal, questions: [] });
    await expect(acceptProposal(held, id, { madeOn: old })).rejects.toBeInstanceOf(MotionChangedError);
    expect(await readMotion(root, "infeed")).toEqual(motion);
    const saved = await changeMotion(held, [target], { madeOn: motionStamp(motion) });
    expect(saved.target).toBe(4);
  });

  it("checks the changed motion once on save, while saveMotion still refuses an invalid file", async () => {
    const held = await takeLock(root, "infeed");
    await saveMotion(held, motion);
    const parse = vi.spyOn(SavedMotion, "safeParse");
    try {
      await changeMotion(held, [{ change: "target", target: 5 }], { madeOn: motionStamp(motion) });
      // Once as the file is read, once for the changed file: never a third time when writing it.
      expect(parse).toHaveBeenCalledTimes(2);
    } finally {
      parse.mockRestore();
    }
    const invalid = { ...motion, steps: motion.steps.map((step, at) => (at === 0 ? { ...step, start: { after: "s3" } } : step)) };
    await expect(saveMotion(held, invalid)).rejects.toBeInstanceOf(MotionChangeError);
  });

  it("writes the same file text from changeMotion and saveMotion, refuses a lost lock, and settles a half-finished switch", async () => {
    const held = await takeLock(root, "infeed");
    const paths = modulePaths(root, "infeed");
    await saveMotion(held, { ...motion, target: 5 });
    const fromSave = await readFile(paths.motion, "utf8");
    await saveMotion(held, motion);
    await changeMotion(held, [{ change: "target", target: 5 }], { madeOn: motionStamp(motion) });
    expect(await readFile(paths.motion, "utf8")).toBe(fromSave);

    // A switch that stopped halfway holds the new machine inside current.json until the next write settles it.
    const switched = { ...motion, target: 9 };
    await writeFile(
      paths.current,
      JSON.stringify({ format: 1, revision: "rev01", newest: "rev01", machine: { motion: switched, look: { format: 1 }, placement: { format: 1, up: "y" } } }),
    );
    const afterSwitch = await changeMotion(held, [{ change: "target", target: 11 }]);
    expect(afterSwitch.target).toBe(11);
    expect(await readFile(paths.current, "utf8")).not.toContain("machine");
    expect(JSON.parse(await readFile(paths.placement, "utf8"))).toEqual({ format: 1, up: "y" });
    expect((await readMotion(root, "infeed"))?.target).toBe(11);

    // Takeover between writing the temporary file and renaming it must fail at the second lock check, leaving the file and folder clean.
    const beforeTakeover = await readFile(paths.motion, "utf8");
    const expectRefused = async (target: number) => {
      await expect(changeMotion(held, [{ change: "target", target }])).rejects.toBeInstanceOf(LockLostError);
      expect(await readFile(paths.motion, "utf8")).toBe(beforeTakeover);
      expect((await readdir(paths.root)).filter((name) => name.endsWith(".tmp"))).toEqual([]);
    };
    let tookOver = false;
    pause.onTempMotion = async () => {
      tookOver = true;
      await releaseLock(held);
      await takeLock(root, "infeed", { user: "Engineer B", computer: "Computer B" });
    };
    await expectRefused(12);
    expect(tookOver).toBe(true);
    // And a later changeMotion after takeover fails before writing even a temporary file.
    let wroteTemp = false;
    pause.onTempMotion = async () => {
      wroteTemp = true;
    };
    await expectRefused(13);
    expect(wroteTemp).toBe(false);
  });
});
