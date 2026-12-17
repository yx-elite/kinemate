import { readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { mergeProposal, motionStamp, Proposal } from "@kinemate/schema";
import { beforeEach, describe, expect, it } from "vitest";
import { InvalidFileError, LockLostError, MotionChangedError, MotionChangeError, ProposalNotFoundError } from "./errors.ts";
import { releaseLock, takeLock } from "./lock/take-lock.ts";
import { acceptProposal, changeMotion, readMotion, saveMotion } from "./motion.ts";
import { saveProposal } from "./proposals.ts";
import { modulePaths } from "./paths.ts";
import { tempFolder } from "./test-helpers.ts";

const proposal = Proposal.parse(JSON.parse(readFileSync(new URL("../../schema/test/proposal-problems.json", import.meta.url), "utf-8")).proposal);
const motion = mergeProposal(null, "p001", proposal);

let root: string;
beforeEach(async () => {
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
    await expect(changeMotion(held, [target], old)).rejects.toBeInstanceOf(MotionChangedError);
    const run = { adapter: "claude-code", model: "claude-opus-5-5", usd: 0.3, usdExact: false, seconds: 50 } as const;
    const id = await saveProposal(held, { format: 1, revision: "rev01", sha256: "a".repeat(64), recipe: 1, madeAt: "2026-12-12T10:00:00.000Z", madeBy: held.lock.builder, run, hint: "", proposal, questions: [] });
    await expect(acceptProposal(held, id, old)).rejects.toBeInstanceOf(MotionChangedError);
    expect(await readMotion(root, "infeed")).toEqual(motion);
    const saved = await changeMotion(held, [target], motionStamp(motion));
    expect(saved.target).toBe(4);
  });
});
