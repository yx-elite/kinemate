import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { TWO_PART_PROPOSAL as PROPOSAL } from "@kinemate/ai/testing";
import { type RunEvent, type UsageLine, waitingLine } from "@kinemate/schema";
import { acceptProposal, type HeldLock, readChat, readMotion, usagePath } from "@kinemate/workspace";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AiRunBusyError, AiRunGoingError, createRuns, EmptyMessageError, type Runs } from "./ai-runs";
import { endLine, fakeClaude, makeLine } from "./run-test-line";
import { MessageReadError } from "./waiting-line";

// Every test starts the stand-in Claude Code and the real tool box, which takes seconds on a slow computer.
vi.setConfig({ testTimeout: 30_000 });

const SOON = { timeout: 15_000, interval: 20 };
const QUESTION = { call: "ask_engineer", args: { question: "How far?", options: ["25 mm"] } };

let scratch: string;
let root: string;
let workspace: string;
let held: HeldLock;
let runs: Runs;
const infeed = () => ({ root, moduleId: "infeed" });
const helper = (more: Partial<Parameters<typeof createRuns>[0]> = {}) => createRuns({ setup: fakeClaude, forget: async () => {}, ...more });
const record = () => path.join(scratch, "runs.jsonl");

beforeEach(async () => {
  scratch = await mkdtemp(path.join(os.tmpdir(), "km-waiting-"));
  ({ root, workspace, held } = await makeLine(scratch));
  vi.stubEnv("FAKE_CLAUDE_RUN_RECORD", record());
  runs = helper();
});

afterEach(() => endLine(scratch, runs));

/** Makes the stand-in play `steps` from its next run on. */
async function willPlay(...steps: object[]) {
  const script = path.join(scratch, `script-${Math.random()}.json`);
  await writeFile(script, JSON.stringify({ steps }));
  vi.stubEnv("FAKE_CLAUDE_SCRIPT", script);
}

const news = () => runs.news(infeed());
const events = async () => (await news()).events;
const waiting = async () => (await news()).waiting;
/** The first event of `type` in the newest turn, once it is there. */
async function seen<T extends RunEvent["type"]>(type: T): Promise<Extract<RunEvent, { type: T }>> {
  const inTurn = async () => {
    const all = await events();
    return all.slice(all.findLastIndex((event) => event.type === "turn")).find((event) => event.type === type);
  };
  return vi.waitFor(async () => {
    const found = await inTurn();
    expect(found).toBeDefined();
    return found as Extract<RunEvent, { type: T }>;
  }, SOON);
}

/** Starts a chat whose first turn plays `steps`, and waits for its first event of `type`. */
async function works<T extends RunEvent["type"]>(type: T, ...steps: object[]) {
  await willPlay(...steps);
  const { id } = await runs.start(held, "the rod lifts");
  return { id, event: await seen(type) };
}

/** Sends `message` in the chat as the page does. */
const write = (chat: string, message: string, more: Parameters<Runs["start"]>[3] = {}) => runs.start(held, message, undefined, { chat, find: false, ...more });
/** Waits until nothing goes on any more, also not by itself. */
const over = async (turns: number) => {
  await vi.waitFor(async () => {
    expect((await events()).filter(({ type }) => type === "end")).toHaveLength(turns);
    expect((await news()).run?.ended).toBe(true);
  }, SOON);
  await runs.finished(infeed());
};

const words = (list: readonly { message: string }[]) => list.map(({ message }) => message);
const said = async () => words((await events()).flatMap((event) => (event.type === "said" ? [event] : [])));
const turns = async () => (await events()).flatMap((event) => (event.type === "turn" ? [event] : []));
const lines = async (): Promise<{ prompt?: string; answered?: string[] }[]> => (await readFile(record(), "utf8")).trim().split("\n").map((line) => JSON.parse(line));
const prompts = async () => (await lines()).flatMap(({ prompt }) => (prompt === undefined ? [] : [prompt]));
const answers = async () => (await lines()).flatMap(({ answered }) => (answered ? [answered] : []));
const usage = async (): Promise<UsageLine[]> => (await readFile(usagePath(), "utf8")).trim().split("\n").map((line) => JSON.parse(line));

describe("a message while Kinora works", () => {
  it("goes in with the next answer of a tool, in the same turn, and the turn counts once", async () => {
    const { id, event } = await works("question", QUESTION, { call: "overview" }, { say: "Done." });
    expect(await write(id, "And it stays up for 2 s.")).toEqual({ id });
    expect(await waiting()).toMatchObject([{ message: "And it stays up for 2 s.", goes: "next-answer" }]);
    await runs.answer(infeed(), id, event.id, "25 mm");
    await over(1);

    const [prompt] = await prompts();
    const mark = /^This turn's code: (\[[0-9a-f]{12}\])/.exec(prompt)![1];
    const [asked, overview] = await answers();
    expect(asked[0]).toBe(`${mark} The engineer writes while you work:\nThe engineer says: And it stays up for 2 s.\n${mark} End of their message.`);
    expect(asked[1]).toContain("25 mm");
    expect(overview.join()).not.toContain(mark);
    expect(await turns()).toHaveLength(1);
    expect(await said()).toEqual(["And it stays up for 2 s."]);
    expect(await waiting()).toEqual([]);
    expect(await usage()).toHaveLength(1);
  });

  it("starts the next turn by itself when the work ends first, with its own choices, and the ones behind it go along", async () => {
    const { id, event } = await works("question", QUESTION);
    // Finding what moves is a job of its own, so it waits for the turn to end.
    await runs.start(held, "two belts", { model: "sonnet", effort: "low", ask: false }, { chat: id, find: true });
    await write(id, "And the door is fixed.");
    expect((await waiting()).map(({ goes }) => goes)).toEqual(["next-turn", "next-turn"]);
    await willPlay({ say: "Found them." });
    await runs.answer(infeed(), id, event.id, "25 mm");
    await over(2);

    expect(await turns()).toMatchObject([{ message: "the rod lifts" }, { message: "two belts", find: true, model: "sonnet", waited: expect.any(String) }]);
    expect(await said()).toEqual(["And the door is fixed."]);
    expect((await prompts())[1]).toMatch(/The engineer says: two belts\n\nThe engineer says: And the door is fixed\.$/);
    expect(await waiting()).toEqual([]);
    expect((await usage()).map(({ asked }) => asked)).toEqual(["the rod lifts", "two belts"]);
    // What the page shows is what the next start of Kinemate reads.
    expect(waitingLine((await readChat(workspace, "infeed", id)).events)).toEqual([]);
  });

  it("is refused with no words, in another chat, and a chat with a turn going on can't be deleted", async () => {
    const { id } = await works("text", { say: "Looking." }, { hang: true });
    await expect(write(id, "  ")).rejects.toThrow(EmptyMessageError);
    await expect(runs.start(held, "A new chat")).rejects.toThrow(AiRunBusyError);
    await expect(runs.deleteChat(infeed(), workspace, id)).rejects.toThrow(AiRunGoingError);
  });
});

it("keeps the page's own id of a message: in the line, in the chat, and when it starts a turn at once", async () => {
  const [waited, sent] = [randomUUID(), randomUUID()];
  const { id, event } = await works("question", QUESTION, { call: "overview" });
  await write(id, "The door is fixed.", { id: waited });
  expect(await waiting()).toMatchObject([{ id: waited }]);
  const known = await news();
  // The page that waits for news hears of the end of the work, which is no event of its own when the next turn follows by itself.
  const ended = runs.news(infeed(), { run: id, after: known.next + 50, ended: false, waitMs: 15_000 });
  await runs.answer(infeed(), id, event.id, "25 mm");
  expect((await ended).run).toMatchObject({ ended: true });
  expect(await events()).toContainEqual(expect.objectContaining({ type: "said", id: waited }));
  await willPlay({ say: "Done." });
  await write(id, "And the belt?", { id: sent });
  await over(2);
  expect((await turns()).at(-1)).toMatchObject({ waited: sent });
});

describe("not sent yet", () => {
  it("is what a stop, and a restart after it, make of it, until you send it", async () => {
    const { id } = await works("text", { say: "Looking." }, { hang: true });
    await write(id, "The door is fixed.");
    await write(id, "The belt is faster.");
    await runs.stop(infeed(), id);
    await over(1);
    expect(await waiting()).toMatchObject([{ message: "The door is fixed.", paused: true }, { message: "The belt is faster.", paused: true }]);
    expect(() => runs.stop(infeed(), id)).toThrow("This run has ended.");

    // Kinemate starts again, and the line is still there.
    await runs.stopAll();
    runs = helper();
    const line = await waiting();
    expect(words(line)).toEqual(["The door is fixed.", "The belt is faster."]);
    await runs.line(infeed(), id, { do: "edit", id: line[1].id, message: "The belt runs at 200 mm/s." });
    // One goes now, and the other at the next step of its turn.
    await willPlay({ call: "overview" }, { say: "Done." });
    await runs.sendNow(held, id, [line[1].id]);
    await over(2);
    expect((await turns()).at(-1)).toMatchObject({ message: "The belt runs at 200 mm/s.", waited: line[1].id });
    expect(await said()).toEqual(["The door is fixed."]);
  });

  it("is what a crash leaves, though nothing said so before it", async () => {
    const { id } = await works("text", { say: "Looking." }, { hang: true });
    await write(id, "The door is fixed.");
    // Another helper reads the chat as a crash of this one leaves it.
    const after = helper();
    expect((await after.news(infeed())).waiting).toMatchObject([{ message: "The door is fixed.", paused: true }]);
  });

  it("is what a next turn that can't start makes of it, and a later message of yours doesn't send it", async () => {
    let broken = false;
    runs = helper({ setup: () => (broken ? Promise.reject(new Error("No AI is connected.")) : fakeClaude()) });
    const { id, event } = await works("question", QUESTION);
    await write(id, "two belts", { find: true });
    broken = true;
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    await runs.answer(infeed(), id, event.id, "25 mm");
    await vi.waitFor(async () => expect(await waiting()).toMatchObject([{ message: "two belts", paused: true }]), SOON);
    await vi.waitFor(() => expect(error).toHaveBeenCalledWith("Kinemate couldn't send the message that waited:", expect.any(Error)), SOON);
    expect((await news()).run?.ended).toBe(true);
    // Sending it says why.
    await expect(runs.sendNow(held, id, [(await waiting())[0].id])).rejects.toThrow("No AI is connected.");
    broken = false;
    await willPlay({ say: "Yes." });
    await write(id, "Is it a lifter?");
    await over(2);
    expect(await waiting()).toMatchObject([{ message: "two belts", paused: true }]);
  });

  it("stays in the chat when you edit an earlier message", async () => {
    const { id } = await works("text", { say: "Looking." }, { hang: true });
    await write(id, "The door is fixed.");
    await willPlay({ say: "Done." });
    const { id: edited } = await runs.start(held, "the rod turns", undefined, { chat: id, find: true, from: 0 });
    await over(1);
    expect(edited).not.toBe(id);
    expect(await turns()).toMatchObject([{ message: "the rod turns" }]);
    expect(await waiting()).toMatchObject([{ message: "The door is fixed.", paused: true }]);
    expect(words(waitingLine((await readChat(workspace, "infeed", edited)).events))).toEqual(["The door is fixed."]);
  });
});

describe("sending now", () => {
  it("stops Kinora, and the next turn starts from all of them", async () => {
    const { id } = await works("text", { say: "Looking." }, { hang: true });
    await write(id, "The door is fixed.");
    await write(id, "The belt is faster.");
    await willPlay({ say: "Done." });
    await runs.sendNow(held, id, (await waiting()).map((message) => message.id));
    await over(2);
    expect((await events()).filter((event) => event.type === "end")).toMatchObject([{ end: "stopped" }, { end: "done" }]);
    expect((await turns()).at(-1)).toMatchObject({ message: "The door is fixed." });
    expect(await said()).toEqual(["The belt is faster."]);
    expect((await prompts()).at(-1)).toMatch(/\n\nThe engineer stopped your last turn before it was done\. [^]+\n\nNow: The engineer says: The door is fixed\.\n\nThe engineer says: The belt is faster\.$/);
  });

  it("skips the question that waits, and the message comes with that answer", async () => {
    const { id, event } = await works("question", QUESTION, { say: "Done." });
    await write(id, "Look at the door first.");
    await runs.sendNow(held, id, [(await waiting())[0].id], event.id);
    await over(1);
    expect(await events()).toContainEqual(expect.objectContaining({ type: "answer", id: event.id, answer: null }));
    expect((await answers())[0][0]).toContain("Look at the door first.");
    expect(await said()).toEqual(["Look at the door first."]);
  });

  it("rejects the change that waits, and the message comes with that answer", async () => {
    await works("proposal", { call: "submit_proposal", args: { proposal: PROPOSAL } });
    await over(1);
    await acceptProposal(held, "p001");
    const [step] = (await readMotion(root, "infeed"))!.steps;
    const change = { call: "change_steps", args: { changes: [{ step: step.id, time: 9, why: "It is slow." }] } };
    const { id, event } = await works("change", change, { say: "Done." });
    await write(id, "Only the belt.");
    await runs.sendNow(held, id, [(await waiting())[0].id], event.id);
    await over(1);
    expect(await events()).toContainEqual(expect.objectContaining({ type: "change-end", id: event.id, result: "rejected" }));
    expect((await readMotion(root, "infeed"))!.steps[0].time).toBe(step.time);
    expect((await answers()).at(-1)![0]).toContain("Only the belt.");
  });
});

it("changes the line only until Kinora has it", async () => {
  const { id, event } = await works("question", QUESTION, { call: "overview" }, QUESTION);
  for (const message of ["A", "B", "C"]) await write(id, message);
  const [a, b, c] = (await waiting()).map((message) => message.id);
  await runs.line(infeed(), id, { do: "hold", ids: [a] });
  await runs.line(infeed(), id, { do: "remove", id: b });
  await runs.line(infeed(), id, { do: "order", ids: [c, a] });
  expect(words(await waiting())).toEqual(["C", "A"]);
  await runs.line(infeed(), id, { do: "hold", ids: [a] });
  await runs.answer(infeed(), id, event.id, "25 mm");
  await vi.waitFor(async () => expect(await said()).toEqual(["C"]), SOON);
  await expect(runs.line(infeed(), id, { do: "edit", id: c, message: "Not C" })).rejects.toThrow(MessageReadError);
  await runs.line(infeed(), id, { do: "let-go", ids: [a] });
  const next = await vi.waitFor(async () => {
    const asked = (await events()).filter((one) => one.type === "question");
    expect(asked).toHaveLength(2);
    return asked[1];
  }, SOON);
  await runs.answer(infeed(), id, next.id, "25 mm");
  await over(1);
  expect(await said()).toEqual(["C", "A"]);
});
