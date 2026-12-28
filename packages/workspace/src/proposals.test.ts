import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { ProposalFile } from "@kinemate/schema";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { HeldLock } from "./lock/lock.ts";

/** Runs once, just before a proposal's file is written, like a computer that falls asleep there and wakes up after it. */
const asleep = vi.hoisted(() => ({ during: undefined as undefined | (() => Promise<void>) }));
vi.mock("node:fs/promises", async (original) => {
  const real = await original<typeof import("node:fs/promises")>();
  return {
    ...real,
    writeFile: async (...args: Parameters<typeof real.writeFile>) => {
      const { during } = asleep;
      if (during && String(args[0]).includes("proposal.json")) {
        asleep.during = undefined;
        await during();
      }
      return real.writeFile(...args);
    },
  };
});

const { LockLostError } = await import("./errors.ts");
const { cleanLeftovers } = await import("./leftovers.ts");
const { releaseLock, takeLock, takeOver } = await import("./lock/take-lock.ts");
const { modulePaths } = await import("./paths.ts");
const { listProposals, readNewestProposal, saveProposal } = await import("./proposals.ts");
const { tempFolder, tree, useTempHome } = await import("./test-helpers.ts");

let root: string;
let held: HeldLock;
const proposals = () => modulePaths(root, "infeed").proposals;

const PROPOSAL = {
  belts: [{ id: "top", name: "Top belt", parts: ["Unit/Belt:1"], direction: [-1, 0, 0], surface: 900, evidence: "Twin belts", sure: "high" }],
  groups: [],
  stations: [],
  cycle: [],
} satisfies ProposalFile["proposal"];

const file = (): ProposalFile => ({
  format: 1,
  revision: "rev01",
  sha256: "a".repeat(64),
  recipe: 1,
  madeAt: "2026-12-12T10:00:00.000Z",
  madeBy: held.lock.builder,
  run: { adapter: "claude-code", model: "claude-opus-5-5", usd: 0.3, usdExact: false, seconds: 50 },
  hint: "",
  proposal: PROPOSAL,
  questions: [{ question: "Which way?", options: ["Left", "Right"], answer: null }],
});

beforeEach(async () => {
  root = await tempFolder("proposals");
  await mkdir(modulePaths(root, "infeed").root, { recursive: true });
  held = await takeLock(root, "infeed");
});

useTempHome();

describe("saveProposal", () => {
  it("saves p001/proposal.json, then p002, and lists them newest first", async () => {
    expect(await saveProposal(held, file())).toBe("p001");
    expect(await saveProposal(held, { ...file(), hint: "pallets go left" })).toBe("p002");

    expect(await tree(proposals())).toEqual(["p001/", "p001/proposal.json", "p002/", "p002/proposal.json"]);
    expect(JSON.parse(await readFile(path.join(proposals(), "p001", "proposal.json"), "utf8"))).toEqual(file());
    const listed = await listProposals(root, "infeed");
    expect(listed.map((proposal) => [proposal.id, proposal.hint])).toEqual([
      ["p002", "pallets go left"],
      ["p001", ""],
    ]);
    expect(listed[1]).toEqual({ id: "p001", ...file(), format: undefined });
  });

  it("saves nothing once someone took over", async () => {
    await releaseLock(held);
    await takeLock(root, "infeed", { user: "Engineer B", computer: "Computer B" });

    await expect(saveProposal(held, file())).rejects.toBeInstanceOf(LockLostError);
    expect(await listProposals(root, "infeed")).toEqual([]);
  });

  it("never writes over the new builder's proposal when your computer slept through their takeover", async () => {
    asleep.during = async () => {
      const theirs = await takeOver(root, "infeed", { kind: "theirs-stale", lock: held.lock, claim: 0 }, { user: "Engineer B", computer: "Computer B" });
      await cleanLeftovers(theirs);
      expect(await saveProposal(theirs, { ...file(), hint: "theirs" })).toBe("p001");
    };

    await expect(saveProposal(held, { ...file(), hint: "yours, from before" })).rejects.toBeInstanceOf(LockLostError);
    expect((await listProposals(root, "infeed")).map(({ id, hint }) => [id, hint])).toEqual([["p001", "theirs"]]);
    expect(await tree(proposals())).toEqual(["p001/", "p001/proposal.json"]);
  });

  it("refuses a proposal that doesn't fit together, and saves nothing", async () => {
    const wrong = { ...file(), proposal: { ...PROPOSAL, groups: [{ id: "pallets", name: "Pallets", parts: ["Unit/Pallet:1"], kind: "carried", on: "nowhere", evidence: "On the belt", sure: "high" }] } } as ProposalFile;

    await expect(saveProposal(held, wrong)).rejects.toThrow(/which is not a belt/);
    expect(await tree(root)).not.toContain("modules/infeed/proposals/p001/");
  });
});

describe("listProposals", () => {
  it("lists none for a module that has no proposals folder", async () => {
    expect(await listProposals(root, "infeed")).toEqual([]);
  });

  it("leaves out what a crash left halfway through a save, and the next builder deletes it", async () => {
    await saveProposal(held, file());
    await mkdir(path.join(proposals(), ".saving-1"));
    await writeFile(path.join(proposals(), ".saving-1", "proposal.json"), JSON.stringify(file()));
    // An older Kinemate made the numbered folder first.
    await mkdir(path.join(proposals(), "p002"));

    expect((await listProposals(root, "infeed")).map((proposal) => proposal.id)).toEqual(["p001"]);
    expect((await readNewestProposal(root, "infeed"))?.id).toBe("p001");
    await cleanLeftovers(held);
    expect(await tree(proposals())).toEqual(["p001/", "p001/proposal.json"]);
  });

  it("readNewestProposal returns undefined when empty and matches the newest entry of listProposals", async () => {
    expect(await readNewestProposal(root, "infeed")).toBeUndefined();
    await saveProposal(held, { ...file(), hint: "first" });
    await saveProposal(held, { ...file(), hint: "second" });
    const [newest] = await listProposals(root, "infeed");
    expect(await readNewestProposal(root, "infeed")).toEqual(newest);
  });
});
