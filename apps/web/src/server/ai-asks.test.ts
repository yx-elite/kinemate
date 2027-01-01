import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { AskedKinora, UsageLine } from "@kinemate/schema";
import { currentRevision, type HeldLock, readMotion, usagePath } from "@kinemate/workspace";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type Asks, createAsks, QuestionGoneError } from "./ai-asks";
import type { AsksKept } from "./ai-running";
import { AiRunBusyError, createRuns, type Runs } from "./ai-runs";
import { fakeClaude, makeUpdate } from "./run-test-line";

// Every test starts the stand-in Claude Code and the real tool box, which takes seconds on a slow computer.
vi.setConfig({ testTimeout: 20_000 });

const ID = "place:lift";
const CHOICE = { effort: "medium", ask: false } as const;
const WHY = "The base of the lift stands 40 mm higher.";

let scratch: string;
let held: HeldLock;
let runs: Runs;
let asks: Asks;
let kept: AsksKept;
let forgotten: string[];
const lift = () => ({ root: held.root, moduleId: "lift" });
const cache = (folder: string) => readdir(path.join(scratch, "home", "cache", folder));

afterEach(async () => {
  await runs.stopAll();
  vi.unstubAllEnvs();
  await rm(scratch, { recursive: true, force: true, maxRetries: 5 });
});

beforeEach(async () => {
  scratch = await mkdtemp(path.join(os.tmpdir(), "km-ai-asks-"));
  ({ held } = await makeUpdate(scratch));
  vi.stubEnv("FAKE_CLAUDE_RUN_RECORD", path.join(scratch, "runs.jsonl"));
  forgotten = [];
  kept = { asks: new Set(), news: 0, waiting: new Set(), folders: new Set() };
  runs = createRuns({ setup: fakeClaude, forget: async () => {}, asks: kept });
  asks = createAsks({ setup: fakeClaude, forget: async (_, folder) => void forgotten.push(folder), runs, kept });
});

/** Asks about the lift. The stand-in then plays `steps`. */
async function ask(steps: object[], script: object = {}) {
  const file = path.join(scratch, "script.json");
  await writeFile(file, JSON.stringify({ steps, ...script }));
  vi.stubEnv("FAKE_CLAUDE_SCRIPT", file);
  await asks.start(held, "rev02", ID, {}, CHOICE);
}
const answer = (args: object) => ({ call: "answer_question", args: { why: WHY, ...args } });

/** Follows the question as the page does, until Kinora replied or it is gone. */
async function replied(): Promise<AskedKinora | undefined> {
  for (let after: number | undefined; ; ) {
    const news = await asks.news(lift(), "rev02", { after, waitMs: 5_000 });
    after = news.news;
    if (news.asked[0]?.reply || news.asked.length === 0) return news.asked[0];
  }
}
const lines = async (file: string) => (await readFile(file, "utf8")).trim().split("\n").map((line) => JSON.parse(line) as Record<string, unknown>);

it("gives Kinora's answer and its reason, changes nothing, and leaves only what it cost", async () => {
  await ask([answer({ answer: "moved" })]);
  expect(await replied()).toMatchObject({ question: { id: ID, asks: "place" }, reply: { says: "answer", answer: "moved", why: WHY } });
  await [...kept.asks][0]!.finished;

  expect(await currentRevision(held.root, "lift")).toBe("rev01");
  expect(await readMotion(held.root, "lift")).toMatchObject({ groups: [{ modelledAt: 0 }] });
  const used = (await lines(usagePath())) as UsageLine[];
  expect(used).toMatchObject([{ module: { id: "lift" }, adapter: "claude-code", ended: "done", asked: "Does the motion move with the drawing?" }]);
  expect(await cache("runs")).toEqual([]);
  expect(await cache("questions")).toEqual([]);
  expect(forgotten).toEqual([path.join(scratch, "home", "cache", "questions")]);

  const [started] = await lines(path.join(scratch, "runs.jsonl"));
  expect(started!.prompt).toContain("The module goes from rev01 to the newer file rev02.");
  expect(String(started!.system)).toContain("answer_question");
});

it("sends back an answer that doesn't fit the question, and takes the next one", async () => {
  await ask([answer({ answer: "sideways" }), answer({ answer: "same" })]);
  expect(await replied()).toMatchObject({ reply: { says: "answer", answer: "same" } });
});

it("shows why she can't tell, and that a run ended with no answer", async () => {
  await ask([answer({ cannot_tell: true })]);
  expect((await replied())?.reply).toEqual({ says: "unsure", why: WHY });
  // Asked again, the older reply goes at once.
  await ask([{ say: "Hm." }]);
  expect((await replied())?.reply).toEqual({ says: "nothing", end: "done" });
  await ask([{ limit: { status: "rejected", rateLimitType: "five_hour", resetsAt: 1_800_000_000 } }], { end: "limit" });
  expect((await replied())?.reply).toMatchObject({ says: "nothing", end: "plan-limit" });
});

it("goes one at a time with the chat of its machine, and Stop is as if you never asked", async () => {
  await ask([{ hang: true }]);
  expect(runs.running(lift())).toBe("Lift");
  await expect(runs.start(held, "What moves?")).rejects.toBeInstanceOf(AiRunBusyError);
  await expect(ask([])).rejects.toBeInstanceOf(AiRunBusyError);
  asks.stop(lift(), "rev02", ID);
  expect(await replied()).toBeUndefined();
  expect(runs.running(lift())).toBeUndefined();

  await writeFile(path.join(scratch, "script.json"), JSON.stringify({ steps: [{ hang: true }] }));
  await runs.start(held, "What moves?");
  await expect(ask([])).rejects.toBeInstanceOf(AiRunBusyError);
});

it("stops when this computer no longer builds the module, and forgets the replies after the update", async () => {
  await ask([{ hang: true }]);
  runs.stopModule(lift());
  expect(await replied()).toBeUndefined();

  await ask([answer({ answer: "moved" })]);
  await replied();
  asks.forget(lift());
  expect((await asks.news(lift(), "rev02")).asked).toEqual([]);
});

it("ends the run of one that has her answer, and the next run waits for a forgotten one until then", async () => {
  await ask([answer({ answer: "moved" }), { hang: true }]);
  await replied();
  const [first] = kept.asks;
  asks.forget(lift());
  expect((await asks.news(lift(), "rev02")).asked).toEqual([]);
  expect(kept.asks).toContain(first);
  await first!.finished;
  expect(kept.asks.size).toBe(0);
  expect(await lines(usagePath())).toMatchObject([{ ended: "done" }]);
});

it("never holds up the next start with one that has her answer, whose program hangs", async () => {
  const hanging = [answer({ answer: "moved" }), { hang: true }];
  await ask(hanging);
  expect((await replied())?.reply?.says).toBe("answer");
  // The next question, and then a message in the chat.
  await ask(hanging);
  expect((await replied())?.reply?.says).toBe("answer");
  await writeFile(path.join(scratch, "script.json"), JSON.stringify({ steps: [{ say: "It lifts." }] }));
  await runs.start(held, "What moves?");
  // Each has her answer, so what it cost is no stopped question.
  expect((await lines(usagePath())).slice(0, 2)).toMatchObject([{ ended: "done" }, { ended: "done" }]);
});

it("drops an answer that comes after Stop", async () => {
  await ask([answer({ answer: "moved" })]);
  // As a Stop while the answer is being checked, just before it reaches the run.
  [...kept.asks][0]!.stopWith = "stopped";
  expect((await replied())?.reply?.says).not.toBe("answer");
});

it("refuses a question that isn't asked any more, and starts nothing", async () => {
  await expect(asks.start(held, "rev02", "travel:lift", {}, CHOICE)).rejects.toBeInstanceOf(QuestionGoneError);
  expect(runs.running(lift())).toBeUndefined();
  expect((await asks.news(lift(), "rev02")).asked).toEqual([]);
});

describe("a message of the chat that waits while she answers a question of the compare page", () => {
  /** What the chat's turn and the question play: Kinora speaks and goes on until somebody stops her. */
  const ON_AND_ON = [{ say: "Looking." }, { hang: true }];
  const events = async () => (await runs.news(lift())).events;
  /** A chat whose turn plays `steps`, with `words` in its line. */
  const waits = async (words: string, steps: object[]) => {
    const file = path.join(scratch, "chat.json");
    await writeFile(file, JSON.stringify({ steps }));
    vi.stubEnv("FAKE_CLAUDE_SCRIPT", file);
    const { id } = await runs.start(held, "the table lifts");
    await runs.start(held, words, undefined, { chat: id, find: true });
    return { id, message: (await runs.news(lift())).waiting[0]! };
  };
  /** The message is still there and not sent, and the chat rests. */
  const staysInLine = async (id: string) => {
    const { waiting, run } = await runs.news(lift());
    expect(waiting).toMatchObject([{ id, paused: true }]);
    expect(run?.ended).toBe(true);
  };
  const over = () => vi.waitFor(async () => expect((await events()).some(({ type }) => type === "end")).toBe(true), { timeout: 15_000 });

  it("isn't sent, and holds up nothing: it is refused at once, stays in the line, and goes once the question is over", async () => {
    const { id, message } = await waits("two belts", ON_AND_ON);
    await runs.stop(lift(), id);
    await over();
    await ask(ON_AND_ON);
    // As a new message is.
    await expect(runs.start(held, "hello", undefined, { chat: id, find: false })).rejects.toThrow(AiRunBusyError);
    await expect(runs.sendNow(held, id, [message.id])).rejects.toThrow(AiRunBusyError);
    await staysInLine(message.id);

    asks.stop(lift(), "rev02", ID);
    await vi.waitFor(() => expect(kept.asks.size).toBe(0), { timeout: 15_000 });
    vi.stubEnv("FAKE_CLAUDE_SCRIPT", path.join(scratch, "chat.json"));
    await runs.sendNow(held, id, [message.id]);
    expect((await events()).findLast(({ type }) => type === "turn")).toMatchObject({ message: "two belts", waited: message.id });
  });

  it("doesn't start by itself either, when its hold ends, and the chat doesn't count as working for it", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const { id, message } = await waits("two belts", [{ call: "ask_engineer", args: { question: "How far?", options: ["25 mm"] } }]);
    await runs.line(lift(), id, { do: "hold", ids: [message.id] });
    const question = await vi.waitFor(async () => {
      const asked = (await events()).find((event) => event.type === "question");
      return asked?.type === "question" ? asked.id : Promise.reject(new Error("No question yet."));
    }, { timeout: 15_000 });
    await runs.answer(lift(), id, question, "25 mm");
    await over();
    await runs.finished(lift());
    await ask(ON_AND_ON);
    await runs.line(lift(), id, { do: "let-go", ids: [message.id] });
    await vi.waitFor(() => expect(error).toHaveBeenCalledWith("Kinemate couldn't send the message that waited:", expect.any(AiRunBusyError)), { timeout: 15_000 });
    await staysInLine(message.id);
    error.mockRestore();
  });
});
