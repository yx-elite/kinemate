import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { FAKE_CLAUDE, PYTHON, TWO_PART_PROPOSAL as PROPOSAL, twoPartMachine } from "@kinemate/ai/testing";
import type { RunEvent, UsageLine } from "@kinemate/schema";
import {
  addModule,
  createWorkspace,
  type HeldLock,
  importStep,
  listChats,
  listProposals,
  modulePaths,
  PartListMissingError,
  readChat,
  releaseLock,
  saveSettings,
  takeLock,
  usagePath,
} from "@kinemate/workspace";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AiRunBusyError, AiRunNotFoundError, createRuns, EmptyMessageError, type Runs } from "./ai-runs";
import { createBuilders, NotBuildingError } from "./builders";

// Every test starts the stand-in Claude Code and the real tool box. On a slow computer, such as the
// CI machines, that takes seconds, more than the usual 5 s limit.
vi.setConfig({ testTimeout: 20_000 });

type Step = { say?: string; call?: string; args?: object; permission?: string; hang?: true };

let scratch: string;
let root: string;
let workspace: string;
let held: HeldLock;
let runs: Runs;
const infeed = () => ({ root, moduleId: "infeed" });

/** The part list of the two-part machine, where the worker would have put it. */
async function listParts(revision: string) {
  const cache = modulePaths(root, "infeed").revisionCache(revision);
  const { tree, parts } = twoPartMachine();
  await mkdir(cache.folder, { recursive: true });
  await writeFile(cache.tree, JSON.stringify(tree));
  await writeFile(cache.parts, JSON.stringify(parts));
}

beforeEach(async () => {
  scratch = await mkdtemp(path.join(os.tmpdir(), "km-ai-runs-"));
  vi.stubEnv("KINEMATE_HOME", path.join(scratch, "home"));
  const made = await createWorkspace(scratch, "Line A");
  root = made.path;
  workspace = made.id;
  await addModule(root, "Infeed");
  held = await takeLock(root, "infeed");
  const { revision } = await importStep(held, { name: "unit.stp", body: Readable.from([Buffer.from("ISO-10303-21;\r\nEND-ISO-10303-21;\r\n")]) });
  await listParts(revision.id);
  runs = createRuns({ setup: async () => ({ program: FAKE_CLAUDE, mode: "claude-code", python: PYTHON }), lockCheckEvery: 50 });
});

afterEach(async () => {
  await runs.stopAll();
  vi.unstubAllEnvs();
  await rm(scratch, { recursive: true, force: true });
});

/** Starts a turn of the stand-in, which plays `steps`: a new chat that finds what moves, unless `turn` says otherwise. */
async function start(steps: Step[], hint = "", turn?: { chat?: string; find?: boolean; from?: number }) {
  const script = path.join(scratch, `script-${Math.random()}.json`);
  await writeFile(script, JSON.stringify({ steps }));
  vi.stubEnv("FAKE_CLAUDE_SCRIPT", script);
  return runs.start(held, hint, undefined, turn);
}

/** The first message each run got, from the stand-in's record. */
const prompts = async (record: string): Promise<string[]> =>
  (await readFile(record, "utf8"))
    .trim()
    .split("\n")
    .flatMap((line) => (JSON.parse(line) as { prompt?: string }).prompt ?? []);

/** Follows the run as a page does, until it ends. Calls `onEvent` with each new event. */
async function follow(onEvent: (event: RunEvent, id: string) => unknown = () => {}): Promise<RunEvent[]> {
  const events: RunEvent[] = [];
  for (let after = 0, run: string | undefined; ; ) {
    const news = await runs.news(infeed(), { after, run, waitMs: 5_000 });
    run = news.run?.id;
    after = news.next;
    for (const event of news.events) {
      events.push(event);
      await onEvent(event, run!);
    }
    if (news.run?.ended) return events;
  }
}

/** Waits until the ended run has written its usage line and deleted its folder. */
const settled = () => runs.stopAll();
const usageLines = async (): Promise<UsageLine[]> => (await readFile(usagePath(), "utf8")).trim().split("\n").map((line) => JSON.parse(line));
const kinds = (events: RunEvent[]) => events.filter((event) => event.type !== "cost").map((event) => event.type);
const runFolders = () => readdir(path.join(scratch, "home", "cache", "runs")).catch(() => []);

/** What Claude Code was started with, from the stand-in's `record`, once the run has ended. */
async function startedWith(record: string): Promise<string[]> {
  await follow();
  await settled();
  const [{ args }] = (await readFile(record, "utf8")).trim().split("\n").map((line) => JSON.parse(line) as { args: string[] });
  return args;
}

describe("AI runs", () => {
  it("runs, asks you, saves the proposal into the module, and keeps the chat and the usage line", async () => {
    const { id } = await start(
      [{ say: "Looking at the stopper" }, { call: "ask_engineer", args: { question: "How far?", options: ["25 mm", "20 mm"] } }, { call: "submit_proposal", args: { proposal: PROPOSAL } }],
      "the rod lifts",
    );
    const events = await follow((event, run) => event.type === "question" && runs.answer(infeed(), run, event.id, "25 mm"));
    await settled();

    expect(kinds(events)).toEqual(["turn", "text", "tool", "question", "answer", "tool-end", "tool", "tool-end", "proposal", "end"]);
    expect(events[0]).toMatchObject({ type: "turn", message: "the rod lifts", find: true, model: "claude-opus-5-5" });
    // Each event says when it happened, in seconds after the start, so the page can show how long a step took.
    const times = events.map((event) => event.at ?? -1);
    expect(times.every((at, number) => at >= 0 && at >= (times[number - 1] ?? 0))).toBe(true);
    expect(events.at(-1)).toMatchObject({ type: "end", end: "done", usdExact: true });
    const [proposal] = await listProposals(root, "infeed");
    expect(proposal).toMatchObject({
      id: "p001",
      revision: "rev01",
      madeBy: held.lock.builder,
      run: { adapter: "claude-code", model: "claude-opus-5-5" },
      hint: "the rod lifts",
      proposal: PROPOSAL,
      questions: [{ question: "How far?", options: ["25 mm", "20 mm"], answer: "25 mm" }],
    });
    const chat = await readChat(workspace, "infeed", id);
    expect(chat.head).toMatchObject({ id, workspace: { id: workspace, name: "Line A" }, module: { id: "infeed", name: "Infeed" }, revision: "rev01", hint: "the rod lifts" });
    expect(chat.events).toEqual(events);
    const [line] = await usageLines();
    expect(line).toMatchObject({ module: { id: "infeed", name: "Infeed" }, ended: "done", usdExact: true, models: { "claude-opus-5-5": expect.any(Object) }, asked: "the rod lifts" });
    expect(line.usd).toBe((events.at(-1) as { usd: number }).usd);
    expect(await runFolders()).toEqual([]);
  });

  it("runs on the model and effort you chose, and keeps the model in the chat and the usage line", async () => {
    const record = path.join(scratch, "starts.jsonl");
    vi.stubEnv("FAKE_CLAUDE_RECORD", record);
    const script = path.join(scratch, "script.json");
    await writeFile(script, JSON.stringify({ steps: [{ say: "Quick look" }] }));
    vi.stubEnv("FAKE_CLAUDE_SCRIPT", script);
    const { id } = await runs.start(held, "", { model: "claude-sonnet-5-5", effort: "low", ask: false });
    const args = await startedWith(record);
    expect(args).toEqual(expect.arrayContaining(["--model=claude-sonnet-5-5", "--effort=low"]));
    expect((await readChat(workspace, "infeed", id)).head).toMatchObject({ model: "claude-sonnet-5-5" });
    expect((await usageLines())[0]).toMatchObject({ model: "claude-sonnet-5-5" });
  });

  /** The spending limit the stand-in was started with, on a run with an API key or on a Claude plan. */
  async function budgetOf(mode: "api-key" | "claude-code"): Promise<string | undefined> {
    await runs.stopAll();
    runs = createRuns({ setup: async () => ({ program: FAKE_CLAUDE, mode, ...(mode === "api-key" && { apiKey: "sk-ant-test" }), python: PYTHON }), lockCheckEvery: 50 });
    const record = path.join(scratch, `starts-${Math.random()}.jsonl`);
    vi.stubEnv("FAKE_CLAUDE_RECORD", record);
    await start([{ say: "Quick look" }]);
    return (await startedWith(record)).find((arg) => arg.startsWith("--max-budget-usd="));
  }

  it("stops a run with an API key at the spending limit you set in Settings, unless you turned it off", async () => {
    await saveSettings({ spendingLimitUsd: 5 });
    expect(await budgetOf("api-key")).toBe("--max-budget-usd=5");
    await saveSettings({ spendingLimitOn: false });
    expect(await budgetOf("api-key")).toBeUndefined();
  });

  it("never stops a run on a Claude plan for its cost: the plan has its own limits", async () => {
    await saveSettings({ spendingLimitUsd: 5 });
    expect(await budgetOf("claude-code")).toBeUndefined();
  });

  it("keeps the chat file up to date while the run goes on, so a crash keeps it", async () => {
    const { id } = await start([{ say: "Looking" }, { call: "ask_engineer", args: { question: "Which way?" } }]);
    await follow(async (event, run) => {
      if (event.type !== "question") return;
      // Added as it happened, before anyone answered.
      await vi.waitFor(async () => expect(kinds((await readChat(workspace, "infeed", id)).events)).toEqual(["turn", "text", "tool", "question"]));
      // And note.json holds what the next start needs if the app closes now.
      const [folder] = await runFolders();
      expect(JSON.parse(await readFile(path.join(scratch, "home", "cache", "runs", folder, "note.json"), "utf8"))).toMatchObject({ chat: { workspace, module: "infeed", run: id }, usage: { ended: "app-closed" } });
      await runs.answer(infeed(), run, event.id, null);
    });
  });

  it("Stop ends the run at once, and still writes its usage line", async () => {
    await start([{ say: "Looking" }, { hang: true }]);
    const events = await follow((event, run) => event.type === "text" && runs.stop(infeed(), run));
    await settled();

    expect(events.at(-1)).toMatchObject({ type: "end", end: "stopped" });
    expect((await usageLines()).map((line) => line.ended)).toEqual(["stopped"]);
    expect(await listProposals(root, "infeed")).toEqual([]);
  });

  it("asks you before a tool that isn't the tool box's", async () => {
    await start([{ permission: "Bash" }]);
    const events = await follow((event, run) => event.type === "permission" && runs.permit(infeed(), run, event.id, false));
    expect(events).toContainEqual({ type: "permitted", id: expect.any(String), allow: false, at: expect.any(Number) });
  });

  it("runs one at a time on this computer", async () => {
    await start([{ hang: true }]);
    await expect(runs.start(held, "")).rejects.toBeInstanceOf(AiRunBusyError);
    await expect(Promise.all([runs.stopAll(), runs.start(held, "")])).rejects.toBeInstanceOf(AiRunBusyError);
  });

  it("stops the run when someone takes over the module, and saves nothing", async () => {
    await start([{ say: "Looking" }, { call: "ask_engineer", args: { question: "Which way?" } }, { call: "submit_proposal", args: { proposal: PROPOSAL } }]);
    const events = await follow(async (event) => {
      if (event.type !== "question") return;
      await releaseLock(held);
      await takeLock(root, "infeed", { user: "Engineer B", computer: "Computer B" });
    });
    await settled();

    expect(events.at(-1)).toMatchObject({ type: "end", end: "lock-lost" });
    expect(await listProposals(root, "infeed")).toEqual([]);
    expect((await usageLines()).map((line) => line.ended)).toEqual(["lock-lost"]);
  });

  it("starts nothing before the newest STEP file's part list is made", async () => {
    await importStep(held, { name: "unit-2.stp", body: Readable.from([Buffer.from("ISO-10303-21;\r\n/* 2 */\r\nEND-ISO-10303-21;\r\n")]) });

    await expect(start([])).rejects.toBeInstanceOf(PartListMissingError);
    expect(await runs.news(infeed())).toEqual({ run: null, events: [], next: 0 });
    expect(await runFolders()).toEqual([]);
  });

  it("answers a page that waits as soon as there is news, and a reload from event 0", async () => {
    const waiting = runs.news(infeed(), { waitMs: 5_000 });
    const { id } = await start([{ say: "Looking" }, { hang: true }]);
    const first = await waiting;
    expect(first.run?.id).toBe(id);

    // The stand-in Claude Code takes more than a second to say its first words on a slow computer.
    await vi.waitFor(async () => expect(kinds((await runs.news(infeed(), { after: 0, run: id })).events)).toContain("text"), { timeout: 15_000 });
    const all = await runs.news(infeed(), { after: 0, run: id });
    // A page that followed an older run gets this one's events from the first.
    expect((await runs.news(infeed(), { after: all.next, run: "an older run" })).events).toEqual(all.events);
    expect(() => runs.stop(infeed(), "an older run")).toThrow(AiRunNotFoundError);
  });

  it("holds a page that has seen the end until there is news, so it never asks again and again", async () => {
    const { id } = await start([{ say: "Done" }]);
    const events = await follow();
    const asked = Date.now();
    const news = await runs.news(infeed(), { after: events.length, run: id, waitMs: 300 });
    expect(news.events).toEqual([]);
    expect(Date.now() - asked).toBeGreaterThanOrEqual(250);
    await settled();
  });
});

describe("chats with more than one turn", () => {
  it("goes on in the same chat: the next run gets the chat so far, and the chat file keeps both turns", async () => {
    const record = path.join(scratch, "runs.jsonl");
    vi.stubEnv("FAKE_CLAUDE_RUN_RECORD", record);
    const { id } = await start([{ say: "Found a lifter." }, { call: "submit_proposal", args: { proposal: PROPOSAL } }], "the rod lifts");
    const first = await follow();
    await expect(start([{ say: "It lifts 25 mm." }], "how far does it lift?", { chat: randomUUID(), find: false })).rejects.toBeInstanceOf(AiRunNotFoundError);

    const next = await start([{ say: "It lifts 25 mm." }], "how far does it lift?", { chat: id, find: false });
    expect(next.id).toBe(id);
    const second = (await follow()).slice(first.length);
    await settled();

    expect(kinds(second)).toEqual(["turn", "text", "end"]);
    expect(second[0]).toMatchObject({ type: "turn", message: "how far does it lift?", find: false });
    // Times count from the start of the chat, so the second turn's come after the first's.
    expect(second[0]!.at!).toBeGreaterThanOrEqual(first.at(-1)!.at!);
    const [, asked] = await prompts(record);
    expect(asked).toContain("The chat so far:");
    expect(asked).toContain("Engineer: Find what moves. the rod lifts");
    expect(asked).toContain("You said: Found a lifter.");
    expect(asked).toContain("You handed in proposal p001:");
    // The proposal is in the chat, so it isn't sent a second time.
    expect(asked).not.toContain("newest saved proposal");
    expect(asked).toMatch(/Now: The engineer says: how far does it lift\?$/);
    // The chat file gets its last line just after the run ends in memory.
    await vi.waitFor(async () => expect((await readChat(workspace, "infeed", id)).events).toEqual([...first, ...second]), { timeout: 10_000 });
    expect((await usageLines()).map((line) => line.ended)).toEqual(["done", "done"]);
  });

  it("tells a new chat what moves, from the module's newest saved proposal", async () => {
    const record = path.join(scratch, "runs.jsonl");
    vi.stubEnv("FAKE_CLAUDE_RUN_RECORD", record);
    const { id } = await start([{ call: "submit_proposal", args: { proposal: PROPOSAL } }]);
    await follow();
    const next = await start([{ say: "It lifts." }], "what moves?", { find: false });
    expect(next.id).not.toBe(id);
    await follow();
    await settled();

    const [firstAsked, asked] = await prompts(record);
    expect(firstAsked).toBe("Find what moves in this machine.");
    expect(asked).toMatch(/^What moves in this machine, from the module's newest saved proposal p001: /);
    expect(asked).not.toContain("The chat so far:");
  });

  it("rewinds the chat to an earlier message, stopping Kinora first, and keeps one chat without the turns after it", async () => {
    const record = path.join(scratch, "runs.jsonl");
    vi.stubEnv("FAKE_CLAUDE_RUN_RECORD", record);
    const { id } = await start([{ say: "Found a lifter." }], "the rod lifts");
    const first = await follow();
    await settled();
    await start([{ say: "Looking" }, { call: "ask_engineer", args: { question: "Which rod?" } }], "how far does it lift?", { chat: id, find: false });
    await vi.waitFor(async () => expect(kinds((await runs.news(infeed())).events)).toContain("question"), { timeout: 10_000 });

    // Kinora still waits on you: the rewind stops it, then sends the edited message.
    const rewound = await start([{ say: "About 25 mm up." }], "how high does it lift?", { chat: id, find: false, from: 1 });
    expect(rewound.id).not.toBe(id);
    const after = await follow();
    await settled();

    expect(after.slice(0, first.length)).toEqual(first);
    expect(kinds(after.slice(first.length))).toEqual(["turn", "text", "end"]);
    expect(after[first.length]).toMatchObject({ type: "turn", message: "how high does it lift?" });
    const [, , asked] = await prompts(record);
    expect(asked).toContain("You said: Found a lifter.");
    expect(asked).not.toContain("how far does it lift?");
    await vi.waitFor(async () => expect((await readChat(workspace, "infeed", rewound.id)).events).toEqual(after), { timeout: 10_000 });
    expect((await listChats(workspace, "infeed")).map((chat) => chat.id)).toEqual([rewound.id]);
    expect((await usageLines()).map((line) => line.ended)).toEqual(["done", "stopped", "done"]);

    await expect(start([], "x", { chat: rewound.id, find: false, from: 5 })).rejects.toBeInstanceOf(AiRunNotFoundError);
    const again = await start([{ say: "A lifter." }], "what moves?", { chat: rewound.id, find: false, from: 0 });
    expect(kinds(await follow())).toEqual(["turn", "text", "end"]);
    await settled();
    expect((await listChats(workspace, "infeed")).map((chat) => chat.id)).toEqual([again.id]);
  });

  it("refuses a message with no words that doesn't ask to find what moves", async () => {
    await expect(start([], "  ", { find: false })).rejects.toBeInstanceOf(EmptyMessageError);
  });
});

describe("AI runs and the builder lock", () => {
  it("lets only the window that builds start or stop a run, and Stop building stops it", async () => {
    const builders = createBuilders({ you: held.lock.builder, runs, jobs: { start: async () => {}, cancel: async () => {}, cancelModule: async () => {} } });
    await releaseLock(held);
    const window = crypto.randomUUID();
    await builders.act(infeed(), window, "take");
    await expect(builders.asBuilder(infeed(), crypto.randomUUID(), (lock) => runs.start(lock, ""))).rejects.toBeInstanceOf(NotBuildingError);

    const script = path.join(scratch, "script.json");
    await writeFile(script, JSON.stringify({ steps: [{ say: "Looking" }, { hang: true }] }));
    vi.stubEnv("FAKE_CLAUDE_SCRIPT", script);
    await builders.asBuilder(infeed(), window, (lock) => runs.start(lock, ""));
    await builders.act(infeed(), window, "stop");
    const events = await follow();
    expect(events.at(-1)).toMatchObject({ type: "end", end: "lock-lost" });
    await builders.releaseAll();
  });
});
