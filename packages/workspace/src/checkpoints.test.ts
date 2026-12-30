import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { mkdir, readdir, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { type ChatHead, draftOf, mergeProposal, Proposal, ProposalFile } from "@kinemate/schema";
import { beforeEach, describe, expect, it } from "vitest";
import { chatFiles, deleteChat, listChats, startChat } from "./chats.ts";
import { type ChatRef, readCheckpoint, saveCheckpoint, shareCheckpoints, switchToCheckpoint } from "./checkpoints.ts";
import { CheckpointGoneError, LockLostError } from "./errors.ts";
import { changeLook, readLook } from "./look.ts";
import type { HeldLock } from "./lock/lock.ts";
import { releaseLock, takeLock } from "./lock/take-lock.ts";
import { readMachine, switchMark } from "./machine.ts";
import { acceptProposal, readMotion, saveMotion } from "./motion.ts";
import { clearLocalCopies } from "./local-copies.ts";
import { modulePaths } from "./paths.ts";
import { savePlacement } from "./placement.ts";
import { listProposals, readNewestProposal, saveProposal } from "./proposals.ts";
import { currentRevision, importStep } from "./revisions.ts";
import { stepText, tempFolder, useTempHome } from "./test-helpers.ts";
import { listVersions } from "./versions.ts";

const proposal = Proposal.parse(JSON.parse(readFileSync(new URL("../../schema/test/proposal-problems.json", import.meta.url), "utf-8")).proposal);
const motion = mergeProposal(null, "p001", proposal);
const handedIn = ProposalFile.parse({
  format: 1,
  revision: "rev01",
  sha256: "a".repeat(64),
  recipe: 1,
  madeAt: "2026-12-30T10:00:00.000Z",
  madeBy: { user: "Engineer A", computer: "Computer A" },
  run: { adapter: "claude-code", usd: 0, usdExact: true, seconds: 1 },
  hint: "",
  proposal,
  questions: [],
});

useTempHome();

let root: string;
let held: HeldLock;
let chat: ChatRef;
const paths = () => modulePaths(root, "infeed");
const kept = (of = chat) => readdir(chatFiles(of.workspaceId, of.moduleId, of.id).points);
const head = (): ChatHead => ({ format: 1, startedAt: "2026-12-30T10:00:00.000Z", workspace: { id: chat.workspaceId, name: "Line" }, module: { id: "infeed", name: "Infeed" }, revision: "rev01", hint: "", find: true, adapter: "claude-code" });

beforeEach(async () => {
  root = await tempFolder("checkpoints");
  await mkdir(paths().source, { recursive: true });
  held = await takeLock(root, "infeed");
  await importStep(held, { name: "a.stp", body: Readable.from([stepText("a")]) });
  chat = { workspaceId: randomUUID(), moduleId: "infeed", id: randomUUID() };
});

describe("saveCheckpoint", () => {
  it("keeps the motion, the look and the placement beside the chat, and never the same content twice", async () => {
    const first = await saveCheckpoint(held, chat);
    expect(first).toEqual({ revision: "rev01", look: first.placement, placement: first.look });
    await saveMotion(held, motion);
    const second = await saveCheckpoint(held, chat);
    expect(await kept()).toHaveLength(2);
    expect(await saveCheckpoint(held, chat)).toEqual(second);
    expect(await kept()).toHaveLength(2);
    expect(await readCheckpoint(chat, second)).toEqual({ motion, look: { format: 1 }, placement: { format: 1 } });
    expect(await readCheckpoint(chat, first)).toEqual({ motion: null, look: { format: 1 }, placement: { format: 1 } });
    // The chat's list reads its folder, and must not take this for a chat.
    expect(await listChats(chat.workspaceId, "infeed")).toEqual([]);
  });

  it("packs a motion of 1,000 steps to a small part of its size", async () => {
    const [step] = motion.steps;
    await saveMotion(held, { ...motion, steps: Array.from({ length: 1000 }, (_, at) => ({ ...step, id: `s${at}`, after: [] })) });
    const { motion: hash } = await saveCheckpoint(held, chat);
    const [plain, packed] = await Promise.all([stat(paths().motion), stat(path.join(chatFiles(chat.workspaceId, "infeed", chat.id).points, `${hash}.json.gz`))]);
    expect(packed.size).toBeLessThan(plain.size / 8);
  });

  it("goes with its chat, and not with Clear local copies", async () => {
    await startChat(chat.workspaceId, "infeed", chat.id, head());
    const point = await saveCheckpoint(held, chat);
    await clearLocalCopies();
    expect(await readCheckpoint(chat, point)).toBeDefined();
    await deleteChat(chat.workspaceId, "infeed", chat.id);
    await expect(kept()).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("is shared with a chat that goes on from its turns, and outlives the first one", async () => {
    await startChat(chat.workspaceId, "infeed", chat.id, head());
    const first = await saveCheckpoint(held, chat);
    await saveMotion(held, motion);
    await saveCheckpoint(held, chat);
    const next = { ...chat, id: randomUUID() };
    await shareCheckpoints(chat, next, [first]);
    await deleteChat(chat.workspaceId, "infeed", chat.id);
    expect(await kept(next)).toHaveLength(1);
    expect(await readCheckpoint(next, first)).toMatchObject({ motion: null });
  });

  it("says so when what it kept is missing or damaged", async () => {
    await saveMotion(held, motion);
    const point = await saveCheckpoint(held, chat);
    const file = path.join(chatFiles(chat.workspaceId, "infeed", chat.id).points, `${point.motion}.json.gz`);
    await writeFile(file, "cut");
    await expect(readCheckpoint(chat, point)).rejects.toBeInstanceOf(CheckpointGoneError);
    await rm(file);
    await expect(readCheckpoint(chat, point)).rejects.toBeInstanceOf(CheckpointGoneError);
  });

  it("writes a kept file again when the one there is empty or damaged", async () => {
    await saveMotion(held, motion);
    const point = await saveCheckpoint(held, chat);
    for (const content of ["", "cut"]) {
      await writeFile(path.join(chatFiles(chat.workspaceId, "infeed", chat.id).points, `${point.motion}.json.gz`), content);
      expect(await saveCheckpoint(held, chat)).toEqual(point);
      expect(await readCheckpoint(chat, point)).toMatchObject({ motion });
    }
  });

  it("fails to be shared when the disk can't, but not for a file that is gone already", async () => {
    await saveMotion(held, motion);
    const point = await saveCheckpoint(held, chat);
    const next = { ...chat, id: randomUUID() };
    const folder = chatFiles(chat.workspaceId, "infeed", next.id).points;
    // Something else stands where one of the files must go.
    await mkdir(path.join(folder, `${point.motion}.json.gz`), { recursive: true });
    await expect(shareCheckpoints(chat, next, [point])).rejects.toThrow();
    await rm(folder, { recursive: true });
    await rm(path.join(chatFiles(chat.workspaceId, "infeed", chat.id).points, `${point.motion}.json.gz`));
    await shareCheckpoints(chat, next, [point]);
    expect(await kept(next)).toEqual([`${point.look}.json.gz`]);
  });
});

describe("switchToCheckpoint", () => {
  const back = async (point: Awaited<ReturnType<typeof saveCheckpoint>>, mark: string) => switchToCheckpoint(held, point, await readCheckpoint(chat, point), mark);

  it("puts back the motion with its approvals, the look and the placement, on the same STEP file, with no saved version", async () => {
    const approved = { ...motion, steps: motion.steps.map((step) => ({ ...step, approved: { by: "Engineer A", at: "2026-12-30T10:00:00.000Z" } })) };
    await saveMotion(held, approved);
    await changeLook(held, (look) => ({ ...look, style: { visual: "outline" as const } }));
    await savePlacement(held, { format: 1, up: "y" });
    const was = await readMachine(paths());
    const point = await saveCheckpoint(held, chat);
    await saveMotion(held, { ...motion, steps: [] });
    await changeLook(held, (look) => ({ ...look, style: { visual: "realistic" as const } }));
    await savePlacement(held, { format: 1, up: "z" });

    await back(point, "m1");
    expect(await readMachine(paths())).toEqual(was);
    expect([await currentRevision(root, "infeed"), await switchMark(root, "infeed"), await listVersions(root, "infeed")]).toEqual(["rev01", "m1", []]);
  });

  it("takes the motion away when there was none", async () => {
    const point = await saveCheckpoint(held, chat);
    await saveMotion(held, motion);
    await back(point, "m1");
    expect(await readMotion(root, "infeed")).toBeNull();
  });

  it("ends the draft a later run handed in", async () => {
    const point = await saveCheckpoint(held, chat);
    await saveProposal(held, handedIn);
    await back(point, "m1");
    expect(draftOf(await readMotion(root, "infeed"), await readNewestProposal(root, "infeed"))).toBeNull();
  });

  it("lets the draft that waited wait again, also when a later one was accepted", async () => {
    await saveProposal(held, { ...handedIn, hint: "first" });
    const point = await saveCheckpoint(held, chat);
    expect(point.draft).toBe("p001");
    await saveProposal(held, { ...handedIn, hint: "second" });
    await acceptProposal(held, "p002");
    await back(point, "m1");
    expect((await listProposals(root, "infeed")).map(({ id, hint, past }) => [id, hint, past])).toEqual([["p003", "first", undefined], ["p002", "second", true], ["p001", "first", true]]);
    expect(draftOf(await readMotion(root, "infeed"), await readNewestProposal(root, "infeed"))?.fromProposal).toBe("p003");
  });

  it("leaves the draft that waits alone when the switch fails or a crash comes before it", async () => {
    await saveProposal(held, { ...handedIn, hint: "first" });
    const point = await saveCheckpoint(held, chat);
    await saveProposal(held, { ...handedIn, hint: "second" });
    // Nothing can take the place of a folder: the copy of the first draft is saved, and the switch fails.
    await mkdir(path.join(paths().current, "in-the-way"), { recursive: true });
    await expect(back(point, "m1")).rejects.toThrow();
    await rm(paths().current, { recursive: true });
    const listed = async () => (await listProposals(root, "infeed")).map(({ id, hint, past }) => [id, hint, past]);
    expect(await listed()).toEqual([["p002", "second", undefined], ["p001", "first", undefined]]);
    expect((await readNewestProposal(root, "infeed"))?.id).toBe("p002");
    // Tried again, it goes on as ever.
    await back(point, "m2");
    expect((await readNewestProposal(root, "infeed"))?.hint).toBe("first");
    expect((await saveCheckpoint(held, chat)).draft).toBe("p001");
  });

  it("changes nothing once someone else took over", async () => {
    const point = await saveCheckpoint(held, chat);
    await saveMotion(held, motion);
    await releaseLock(held);
    await takeLock(root, "infeed", { user: "Engineer B", computer: "Computer B" });
    await expect(back(point, "m1")).rejects.toBeInstanceOf(LockLostError);
    expect(await readMotion(root, "infeed")).toEqual(motion);
    expect(await readLook(root, "infeed")).toEqual({ format: 1 });
  });
});
