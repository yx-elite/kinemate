import { readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { motionFromProposal, Proposal } from "@kinemate/schema";
import { beforeEach, describe, expect, it } from "vitest";
import { InvalidFileError, LockLostError, ProposalNotFoundError } from "./errors.ts";
import { releaseLock, takeLock } from "./lock/take-lock.ts";
import { acceptProposal, readMotion, saveMotion } from "./motion.ts";
import { saveProposal } from "./proposals.ts";
import { modulePaths } from "./paths.ts";
import { tempFolder } from "./test-helpers.ts";

const proposal = Proposal.parse(JSON.parse(readFileSync(new URL("../../schema/test/proposal-problems.json", import.meta.url), "utf-8")).proposal);
const motion = motionFromProposal("p001", proposal);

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
    expect(saved).toEqual(motionFromProposal(id, proposal));
    expect(await readMotion(root, "infeed")).toEqual(saved);
    expect(saved.steps.every((step) => step.by === "kinora" && step.guess)).toBe(true);
    await expect(acceptProposal(held, "p999")).rejects.toBeInstanceOf(ProposalNotFoundError);
  });
});
