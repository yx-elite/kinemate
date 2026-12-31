import { cp, mkdtemp, readdir, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { TWO_PART_PROPOSAL as PROPOSAL } from "@kinemate/ai/testing";
import type { KinoraSign, RunEvent, UsageLine } from "@kinemate/schema";
import { type HeldLock, listProposals, readChat, saveSettings, usagePath } from "@kinemate/workspace";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { type Asks, createAsks } from "./ai-asks";
import type { AsksKept } from "./ai-running";
import { AiRunBusyError, createRuns, type Runs } from "./ai-runs";
import { endLine, fakeClaude, makeUpdate } from "./run-test-line";

// Kinora on two machines of one workspace at once, Infeed and Lift. Every test starts the stand-in Claude Code and the
// real tool box twice or more, which takes seconds on a slow computer.
vi.setConfig({ testTimeout: 30_000 });

let scratch: string;
let workspace: string;
let infeed: HeldLock;
let lift: HeldLock;
let runs: Runs;
let asks: Asks;
let kept: AsksKept;
const helper = () => createRuns({ setup: fakeClaude, forget: async () => {}, lockCheckEvery: 50, asks: kept });

beforeEach(async () => {
  scratch = await mkdtemp(path.join(os.tmpdir(), "km-two-machines-"));
  ({ workspace, held: lift, infeed } = await makeUpdate(scratch));
  kept = { asks: new Set(), news: 0, waiting: new Set(), folders: new Set() };
  runs = helper();
  asks = createAsks({ setup: fakeClaude, forget: async () => {}, runs, kept });
});

afterEach(() => endLine(scratch, runs));

/** Makes the stand-in play `steps` in the next run that starts, and only there. */
async function willPlay(steps: object[], script: object = {}) {
  const file = path.join(scratch, `script-${Math.random()}.json`);
  await writeFile(file, JSON.stringify({ steps, ...script }));
  vi.stubEnv("FAKE_CLAUDE_SCRIPT", file);
}

/** Starts a chat on the machine, or the next turn of `chat`, and gives its id. */
async function start(held: HeldLock, hint: string, steps: object[], { chat, ...script }: { chat?: string; end?: string } = {}) {
  await willPlay(steps, script);
  return (await runs.start(held, hint, undefined, { chat })).id;
}

const askAboutLift = async (steps: object[]) => {
  await willPlay(steps);
  await asks.start(lift, "rev02", "place:lift", {}, { effort: "medium", ask: false });
};

const events = async (held: HeldLock) => (await runs.news(held)).events;
/** Waits until something happened on the machine, and gives it. */
async function happened<T extends RunEvent["type"]>(held: HeldLock, type: T, times = 1): Promise<Extract<RunEvent, { type: T }>> {
  return vi.waitFor(
    async () => {
      const found = (await events(held)).filter((event) => event.type === type);
      expect(found.length).toBeGreaterThanOrEqual(times);
      return found.at(-1) as Extract<RunEvent, { type: T }>;
    },
    { timeout: 20_000 },
  );
}
const texts = async (held: HeldLock) => (await events(held)).flatMap((event) => (event.type === "text" ? [event.text] : []));
/** The sign of each machine, as the tabs and the sidebar get them. */
const signs = (): Partial<Record<string, KinoraSign>> => Object.fromEntries(runs.signs().map(({ module, sign }) => [module, sign]));
const usage = async () => (await readFile(usagePath(), "utf8")).trim().split("\n").map((line) => JSON.parse(line) as UsageLine);
const cache = (folder: string) => readdir(path.join(scratch, "home", "cache", folder));

it("works on two machines at once, each with its own chat, question, proposal and cost", async () => {
  const first = await start(infeed, "the rod lifts", [{ say: "The infeed." }, { call: "ask_engineer", args: { question: "Which way?" } }, { call: "submit_proposal", args: { proposal: PROPOSAL } }]);
  const second = await start(lift, "the table lifts", [{ say: "The lift." }, { hang: true }]);
  const question = await happened(infeed, "question");
  await happened(lift, "text");
  expect(signs()).toEqual({ infeed: "ask", lift: "work" });
  expect((await cache("runs")).length).toBe(2);
  expect(await cache("chats")).toEqual([first, second].sort());

  // The answer reaches the one that asked, and her proposal lands in that machine only.
  await runs.answer(lift, second, question.id, "Down");
  expect(signs()).toEqual({ infeed: "ask", lift: "work" });
  await runs.answer(infeed, first, question.id, "Up");
  expect(await happened(infeed, "end")).toMatchObject({ end: "done" });
  expect(await happened(infeed, "answer")).toMatchObject({ answer: "Up" });
  await runs.finished(infeed);
  expect(signs()).toEqual({ infeed: "done", lift: "work" });
  expect(await texts(infeed)).toEqual(["The infeed."]);
  expect(await texts(lift)).toEqual(["The lift."]);
  expect([(await listProposals(infeed.root, "infeed")).length, (await listProposals(lift.root, "lift")).length]).toEqual([1, 0]);
  expect((await readChat(workspace, "lift", second)).events.map(({ type }) => type)).not.toContain("question");
  expect((await usage()).map(({ module, ended }) => [module.id, ended])).toEqual([["infeed", "done"]]);

  // You look at the one that is done. The other still tells you how it ends.
  runs.looked({ workspace, module: "infeed" });
  runs.looked({ workspace, module: "lift" });
  expect(signs()).toEqual({ lift: "work" });
});

it("stops only the run you stop, and says nothing of it with a sign", async () => {
  const first = await start(infeed, "", [{ say: "One." }, { hang: true }]);
  const second = await start(lift, "", [{ say: "Two." }, { hang: true }]);
  runs.stop(infeed, first);
  expect(await happened(infeed, "end")).toMatchObject({ end: "stopped" });
  expect(() => runs.stop(infeed, second)).toThrow();
  expect(runs.goesOn(first)).toBe(false);
  expect(runs.goesOn(second)).toBe(true);
  expect(signs()).toEqual({ lift: "work" });

  // Handing the other machine back stops hers there. You did that yourself, so no red sign.
  runs.stopModule(lift, true);
  expect(await happened(lift, "end")).toMatchObject({ end: "lock-lost" });
  expect(signs()).toEqual({});
});

it("goes on with one machine while the other fails, and shows which", async () => {
  await start(lift, "", [{ call: "ask_engineer", args: { question: "How far?" } }, { say: "Thanks." }]);
  const question = await happened(lift, "question");
  await start(infeed, "", [{ limit: { status: "rejected", rateLimitType: "five_hour", resetsAt: 1_800_000_000 } }], { end: "limit" });
  expect(await happened(infeed, "end")).toMatchObject({ end: "plan-limit" });
  expect(signs()).toEqual({ infeed: "bad", lift: "ask" });

  await runs.answer(lift, (await runs.news(lift)).run!.id, question.id, "100 mm");
  expect(await happened(lift, "end")).toMatchObject({ end: "done" });
  expect(signs()).toEqual({ infeed: "bad", lift: "done" });
});

it("rewinds one machine while Kinora works on the other", async () => {
  await saveSettings({ askBeforeChange: false });
  const first = await start(infeed, "the rod lifts", [{ call: "submit_proposal", args: { proposal: PROPOSAL } }]);
  await happened(infeed, "end");
  await runs.finished(infeed);
  await start(infeed, "slower", [{ say: "Slower." }, { hang: true }], { chat: first });
  await start(lift, "", [{ say: "The lift." }, { hang: true }]);
  await happened(lift, "text");
  const before = await events(lift);

  await runs.rewind(infeed, workspace, first, { turn: 1, keepsChat: false });
  expect((await events(infeed)).slice(-2).map(({ type }) => type)).toEqual(["end", "rewound"]);
  expect(await events(lift)).toEqual(before);
  expect(signs()).toEqual({ lift: "work" });
});

it("refuses a second run on a machine Kinora works on, in the chat and on the compare page", async () => {
  await start(infeed, "", [{ hang: true }]);
  await askAboutLift([{ hang: true }]);
  expect(signs()).toEqual({ infeed: "work", lift: "work" });
  await expect(runs.start(infeed, "")).rejects.toThrow("Kinora is already working on Infeed. Wait until it is done, or stop it first.");
  await expect(runs.start(lift, "")).rejects.toBeInstanceOf(AiRunBusyError);
  await expect(askAboutLift([])).rejects.toThrow("Kinora is already working on Lift.");

  // Stopping the question frees its machine and leaves the other alone.
  asks.stop(lift, "rev02", "place:lift");
  await vi.waitFor(() => expect(runs.running(lift)).toBeUndefined(), { timeout: 20_000 });
  expect(runs.running(infeed)).toBe("Infeed");
  await start(lift, "", [{ say: "Here." }]);
  expect(await happened(lift, "end")).toMatchObject({ end: "done" });
});

it("gives a question of the compare page a folder no other question works in", async () => {
  // As while Kinora works on a question of another machine.
  kept.folders.add(1);
  vi.stubEnv("FAKE_CLAUDE_RUN_RECORD", path.join(scratch, "record.jsonl"));
  await askAboutLift([{ call: "answer_question", args: { why: "It stands higher.", answer: "moved" } }]);
  await [...kept.asks][0]!.finished;
  const [{ cwd }] = (await readFile(path.join(scratch, "record.jsonl"), "utf8")).split("\n").map((line) => JSON.parse(line || "{}") as { cwd: string });
  expect(path.basename(cwd)).toBe("questions-2");
  expect([...kept.folders]).toEqual([1]);
  expect(signs()).toEqual({ lift: "done" });
});

it("ends both runs when Kinemate closes, and shows both chats after it starts again", async () => {
  const first = await start(infeed, "one", [{ say: "One." }, { hang: true }]);
  const second = await start(lift, "two", [{ say: "Two." }, { hang: true }]);
  await Promise.all([happened(infeed, "text"), happened(lift, "text")]);
  // Their folders as a Kinemate that crashed left them. The runs still write their notes meanwhile: a half-written one may be
  // gone again before it is copied.
  const folder = path.join(scratch, "home", "cache", "runs");
  const own = await readdir(folder);
  for (const run of own) await vi.waitFor(async () => expect(await readdir(path.join(folder, run))).toContain("note.json"));
  await Promise.all(own.map((run) => cp(path.join(folder, run), path.join(folder, run.replace(/-[0-9a-f]{12}-/, "-000000000000-")), { recursive: true, filter: (from) => !from.endsWith(".tmp") })));

  await runs.stopAll();
  expect((await usage()).map(({ module, ended }) => [module.id, ended]).sort()).toEqual([["infeed", "app-closed"], ["lift", "app-closed"]]);

  runs = helper();
  await runs.closeLeftovers();
  expect(await readdir(folder)).toEqual([]);
  expect((await usage()).length).toBe(4);
  expect([await runs.news(infeed), await runs.news(lift)].map(({ run }) => [run?.id, run?.ended])).toEqual([[first, true], [second, true]]);
  expect(signs()).toEqual({});
  await start(infeed, "again", [{ say: "On it." }], { chat: first });
  // The end before this one is the crash's, which the next start added to the chat.
  expect(await happened(infeed, "end", 3)).toMatchObject({ end: "done" });
});
