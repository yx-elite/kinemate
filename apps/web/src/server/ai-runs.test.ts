import { randomUUID } from "node:crypto";
import { cp, mkdir, mkdtemp, readdir, readFile, rename, rm, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { setTimeout as sleep } from "node:timers/promises";
import { type RunSettings, startRun } from "@kinemate/ai";
import { FAKE_CLAUDE, PYTHON, TWO_PART_PROPOSAL as PROPOSAL } from "@kinemate/ai/testing";
import { CACHE_RECIPE, type CameraLine, FIRST_TOUR, type PartsFile, type RunEvent, type SentLine, type Tour, type TourShot, type UsageLine } from "@kinemate/schema";
import {
  acceptProposal,
  addModule,
  changeLook,
  changeMotion,
  ChatNotFoundError,
  clearLocalCopies,
  currentRevision,
  type HeldLock,
  importStep,
  listChats,
  listProposals,
  modulePaths,
  PartListMissingError,
  publishCache,
  readChat,
  readLook,
  readMotion,
  readRevision,
  releaseLock,
  restoreVersion,
  saveSettings,
  saveVersion,
  showRevision,
  takeLock,
  updateRevision,
  usagePath,
} from "@kinemate/workspace";
import { setLocale } from "@kinemate/words";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AiRunBusyError, AiRunNotFoundError, createRuns, EmptyMessageError, type Runs, type Setup, TourGoneError, UndoClashError, UndoOutdatedError } from "./ai-runs";
import { createBuilders, NotBuildingError } from "./builders";
import { defineRoute } from "./define-route";
import { endLine, fakeClaude, makeLine } from "./run-test-line";

// Every test starts the stand-in Claude Code and the real tool box. On a slow computer, such as the
// CI machines, that takes seconds, more than the usual 5 s limit.
vi.setConfig({ testTimeout: 20_000 });

type Step = { say?: string; crash?: string; call?: string; args?: object; permission?: string; hang?: true; writes?: string; pieces?: number; every?: number };

let scratch: string;
let root: string;
let workspace: string;
let held: HeldLock;
let runs: Runs;
/** Each Claude Code session a deleted chat asked to forget, with the folder its runs worked in. */
let forgotten: [string, string][];
/** The helper as Kinemate starts it, with the stand-in Claude Code. */
const helper = (more: Partial<Parameters<typeof createRuns>[0]> = {}) =>
  createRuns({ setup: fakeClaude, forget: async (session, folder) => void forgotten.push([session, folder]), lockCheckEvery: 50, ...more });
const infeed = () => ({ root, moduleId: "infeed" });
/** A model Kinemate has no price for: Codex with an API key can't start on it while the spending limit is on, as it is at first. Codex itself never runs. */
const NO_PRICE = { model: "gpt-7-new", effort: "medium", ask: false } as const;
const codexWithKey = async (): Promise<Setup> => ({ connection: { kind: "codex", program: FAKE_CLAUDE, yourHome: scratch, account: "api-key", via: "key", apiKey: "sk-test" }, python: PYTHON });

beforeEach(async () => {
  scratch = await mkdtemp(path.join(os.tmpdir(), "km-ai-runs-"));
  ({ root, workspace, held } = await makeLine(scratch));
  forgotten = [];
  runs = helper();
});

afterEach(() => endLine(scratch, runs));

/** Makes the stand-in play `steps` from its next run on. */
async function willPlay(steps: Step[]) {
  const script = path.join(scratch, `script-${Math.random()}.json`);
  await writeFile(script, JSON.stringify({ steps }));
  vi.stubEnv("FAKE_CLAUDE_SCRIPT", script);
}

/** Starts a turn of the stand-in, which plays `steps`: a new chat that finds what moves, unless `turn` says otherwise. */
async function start(steps: Step[], hint = "", turn?: Parameters<Runs["start"]>[3]) {
  await willPlay(steps);
  return runs.start(held, hint, undefined, turn);
}

/** What every first message starts with: the turn's own code, by which Kinora knows what the engineer writes while she works. */
const CODE = /^This turn's code: \[[0-9a-f]{12}\]\n\n/;
/** What each run started from, from the stand-in's record: its first message after that code, the session it resumed and its folder. */
const records = async (record: string): Promise<{ prompt: string; resume: string | null; cwd: string }[]> =>
  (await readFile(record, "utf8"))
    .trim()
    .split("\n")
    .flatMap((line) => {
      const started = JSON.parse(line) as { prompt?: string; resume: string | null; cwd: string };
      return started.prompt === undefined ? [] : [{ prompt: started.prompt.replace(CODE, ""), resume: started.resume, cwd: started.cwd }];
    });
/** The first message each run got. */
const prompts = async (record: string): Promise<string[]> => (await records(record)).map((started) => started.prompt);
/** The chat's Claude Code session, as its events say. */
const sessionIn = (events: RunEvent[]) => events.findLast((event) => event.type === "session")?.type === "session" ? (events.findLast((event) => event.type === "session") as { id: string }).id : undefined;
const chatsFolder = () => path.join(scratch, "home", "cache", "chats");

/** A chat's first turn, played to its end, with the stand-in's record of what each run started from. */
async function firstTurn() {
  const record = path.join(scratch, "runs.jsonl");
  vi.stubEnv("FAKE_CLAUDE_RUN_RECORD", record);
  const { id } = await start([{ say: "Found a lifter." }], "the rod lifts");
  const first = await follow();
  await settled();
  return { record, id, first };
}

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

/** Rejects every change of the run, and returns what happened in it. */
async function rejected(): Promise<RunEvent[]> {
  const events = await follow((event, run) => event.type === "change" && runs.decide(infeed(), run, event.id, false));
  await settled();
  expect(events.find((event) => event.type === "change-end")).toMatchObject({ result: "rejected" });
  return events;
}

/** Makes `edit` while a change's card waits, then accepts the change, which must then be refused. */
async function refusedAfter(edit: () => Promise<unknown>, why = "changed while"): Promise<void> {
  const events = await follow(async (event, run) => {
    if (event.type !== "change") return;
    await edit();
    runs.decide(infeed(), run, event.id, true);
  });
  await settled();
  expect(events.find((event) => event.type === "change-end")).toMatchObject({ result: "failed", why: expect.stringContaining(why) });
}

const usageLines = async (): Promise<UsageLine[]> => (await readFile(usagePath(), "utf8")).trim().split("\n").map((line) => JSON.parse(line));
const kinds = (events: RunEvent[]) => events.filter((event) => event.type !== "cost" && event.type !== "session").map((event) => event.type);
const runFolders = () => readdir(path.join(scratch, "home", "cache", "runs")).catch(() => []);
/** The check of the run that goes on, as the tool box's `cycle` tool reads it. */
const runCheck = async () => readFile(path.join(scratch, "home", "cache", "runs", (await runFolders())[0]!, "check.txt"), "utf8");

/** The module with Kinora's proposal taken as the engineer's motion, so step tools change it. */
async function savedMotion() {
  await start([{ call: "submit_proposal", args: { proposal: PROPOSAL } }]);
  await follow();
  await settled();
  await acceptProposal(held, "p001");
}

/** The same with a cycle of 20 s, so a tour has a line. */
async function filmedMotion() {
  await savedMotion();
  const motion = await readMotion(root, "infeed");
  await changeMotion(held, [{ change: "step", step: { ...motion!.steps[0]!, time: 20, by: "you" } }]);
}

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

  it("runs with no model picked on the AI's own default: Kinemate's usual one on Claude, none on another AI", async () => {
    const asked = async (kind: "claude-code" | "codex") => {
      await runs.stopAll();
      let model: string | undefined;
      runs = createRuns({
        setup: async () => ({ connection: kind === "codex" ? { kind, program: FAKE_CLAUDE, yourHome: scratch, account: "chatgpt" } : { kind, program: FAKE_CLAUDE }, python: PYTHON }),
        launch: async (settings) => {
          model = settings.model;
          throw new Error("Not started in this test.");
        },
        lockCheckEvery: 50,
      });
      await expect(runs.start(held, "", { effort: "low", ask: false })).rejects.toThrow("Not started in this test.");
      return model;
    };
    expect(await asked("claude-code")).toBe("claude-opus-5-5");
    expect((await usageLines()).at(-1)).toMatchObject({ adapter: "claude-code", model: "claude-opus-5-5" });
    // Codex couldn't list its models and nothing is saved: an empty model, so Codex uses its own.
    expect(await asked("codex")).toBe("");
    const line = (await usageLines()).at(-1);
    expect(line).toMatchObject({ adapter: "codex", ended: "failed" });
    expect(line?.model).toBeUndefined();
  });

  /** The spending limit the stand-in was started with, on a run with an API key or on a Claude plan. */
  async function budgetOf(mode: "api-key" | "claude-code"): Promise<string | undefined> {
    await runs.stopAll();
    runs = createRuns({ setup: async () => ({ connection: { kind: mode, program: FAKE_CLAUDE, ...(mode === "api-key" && { apiKey: "sk-ant-test" }) }, python: PYTHON }), lockCheckEvery: 50 });
    const record = path.join(scratch, `starts-${Math.random()}.jsonl`);
    vi.stubEnv("FAKE_CLAUDE_RECORD", record);
    await start([{ say: "Quick look" }]);
    return (await startedWith(record)).find((arg) => arg.startsWith("--max-budget-usd="));
  }

  it("tells Kinora the language of the window that asked, also when another window asks in its own meanwhile", async () => {
    const record = path.join(scratch, "runs.jsonl");
    vi.stubEnv("FAKE_CLAUDE_RUN_RECORD", record);
    await willPlay([{ say: "Done" }]);
    setLocale("en-XA");
    const started = runs.start(held, "");
    setLocale("en");
    await started;
    await follow();
    await settled();
    expect((await prompts(record))[0]).toMatch(/^The engineer's screen is in .+ \(en-XA\)\./);
  });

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

  it("goes on to its end when you clear the local copies meanwhile", async () => {
    const { id } = await start([{ call: "ask_engineer", args: { question: "How far?" } }, { call: "submit_proposal", args: { proposal: PROPOSAL } }]);
    const events = await follow(async (event, run) => {
      if (event.type !== "question") return;
      await clearLocalCopies(runs.goesOn);
      // The tool box looks for its run folder four times a second, and ends the run once it is gone.
      await sleep(1_000);
      await runs.answer(infeed(), run, event.id, "25 mm");
    });
    expect(events.at(-1)).toMatchObject({ type: "end", end: "done" });
    expect(await readdir(chatsFolder())).toEqual([id]);
    await settled();
    expect(await listProposals(root, "infeed")).toHaveLength(1);
    expect(runs.goesOn(id)).toBe(false);
  });

  it("goes on when you don't answer a question in time, and says so when you answer it after that", async () => {
    runs = helper({ limits: { quietLimitMs: 60_000, answerWithin: 0.5 } });
    await start([{ call: "ask_engineer", args: { question: "How far?" } }, { hang: true }]);
    let asked: string | undefined;
    const events = await follow(async (event, run) => {
      if (event.type === "question") asked = event.id;
      if (event.type === "answer") await expect(runs.answer(infeed(), run, asked!, "25 mm")).rejects.toThrow("Your answer came too late: Kinora went on without it.");
      if (event.type === "tool-end") runs.stop(infeed(), run);
    });
    expect(kinds(events)).toEqual(["turn", "tool", "question", "answer", "tool-end", "end"]);
    expect(events).toContainEqual({ type: "answer", id: asked, answer: null, at: expect.any(Number) });
  });

  it("asks you before a tool that isn't the tool box's", async () => {
    await start([{ permission: "Bash" }]);
    const events = await follow((event, run) => event.type === "permission" && runs.permit(infeed(), run, event.id, false));
    expect(events).toContainEqual({ type: "permitted", id: expect.any(String), allow: false, at: expect.any(Number) });
  });

  it("runs one at a time on a machine", async () => {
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

  it("goes on while the network drive is away for a moment, and saves the proposal once it is back", async () => {
    // Your way to the workspace is a link, as a drive letter is one.
    const drive = path.join(scratch, "Z");
    await symlink(root, drive, "junction");
    root = drive;
    held = { ...held, root };
    await start([{ call: "ask_engineer", args: { question: "Which way?" } }, { call: "submit_proposal", args: { proposal: PROPOSAL } }]);
    const events = await follow(async (event, run) => {
      if (event.type !== "question") return;
      await rename(drive, `${drive}-away`);
      // Long enough for a few checks of the lock.
      await sleep(250);
      await rename(`${drive}-away`, drive);
      runs.answer(infeed(), run, event.id, "Left");
    });
    await settled();

    expect(events.at(-1)).toMatchObject({ type: "end", end: "done" });
    expect((await listProposals(root, "infeed")).map(({ id }) => id)).toEqual(["p001"]);
  });

  it("goes on when a check of the lock fails, such as on a disk that gives an error", async () => {
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);
    const { lock } = modulePaths(root, "infeed");
    const drive = path.join(scratch, "Z");
    await symlink(root, drive, "junction");
    root = drive;
    held = { ...held, root };
    // The lock changes while the drive is away, so no check ever finds it missing, which would mean it is lost.
    const whileAway = async (change: () => Promise<unknown>) => {
      await rename(drive, `${drive}-away`);
      await change();
      await rename(`${drive}-away`, drive);
    };
    await start([{ call: "ask_engineer", args: { question: "Which way?" } }]);
    const events = await follow(async (event, run) => {
      if (event.type !== "question") return;
      // Reading a folder as a file gives an error on every system.
      await whileAway(async () => {
        await rename(lock, `${lock}-aside`);
        await mkdir(lock);
      });
      await sleep(250);
      await whileAway(async () => {
        await rm(lock, { recursive: true });
        await rename(`${lock}-aside`, lock);
      });
      runs.answer(infeed(), run, event.id, "Left");
    });
    await settled();
    process.off("unhandledRejection", unhandled);

    expect(events.at(-1)).toMatchObject({ type: "end", end: "done" });
    expect(unhandled).not.toHaveBeenCalled();
  });

  it("starts nothing before the newest STEP file's part list is made", async () => {
    await importStep(held, { name: "unit-2.stp", body: Readable.from([Buffer.from("ISO-10303-21;\r\n/* 2 */\r\nEND-ISO-10303-21;\r\n")]) });

    await expect(start([])).rejects.toBeInstanceOf(PartListMissingError);
    expect(await runs.news(infeed())).toEqual({ run: null, events: [], next: 0, waiting: [] });
    expect(await runFolders()).toEqual([]);
  });

  it("tells the page why the AI can't start, and only in words written for a person", async () => {
    vi.stubEnv("PORT", "3000");
    const answered = async (from: Runs) => {
      const route = defineRoute({ handler: () => from.start(held, "the rod lifts", NO_PRICE) });
      const response = await route(new Request("http://127.0.0.1:3000/api/x", { method: "POST", headers: { host: "127.0.0.1:3000", origin: "http://127.0.0.1:3000" } }), { params: Promise.resolve({}) });
      return ((await response.json()) as { error: { message: string } }).error.message;
    };
    expect(await answered(helper({ setup: codexWithKey }))).toMatch(/^No price is known for gpt-7-new, .+ turn the limit off in Settings › AI\.$/);

    // A fault of the computer's names files of yours: that stays in the terminal.
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const full = new Error("ENOSPC: no space left on device, mkdir '/Users/engineer-a/kinemate/runs/run-1/questions'");
    expect(await answered(helper({ launch: () => Promise.reject(full) }))).toBe("An unexpected error occurred. Try again, or restart Kinemate.");
    expect(logged).toHaveBeenCalledWith(full);
    logged.mockRestore();
  });

  it("tells a page that waits at once when a start failed", async () => {
    let fail = () => {};
    const setup = vi.fn(() => new Promise<never>((_, reject) => (fail = () => reject(new Error("Sign in first.")))));
    runs = helper({ setup });
    const starting = expect(runs.start(held, "the rod lifts")).rejects.toThrow("Sign in first.");
    const begun = await runs.news(infeed());
    expect(begun.run).toMatchObject({ hint: "the rod lifts", ended: false });

    const waiting = runs.news(infeed(), { run: begun.run!.id, after: begun.next, waitMs: 5_000 });
    await vi.waitFor(() => expect(setup).toHaveBeenCalled(), { timeout: 10_000 });
    const failedAt = Date.now();
    fail();
    await starting;
    expect(await waiting).toEqual({ run: null, events: [], next: 0, waiting: [] });
    expect(Date.now() - failedAt).toBeLessThan(2_000);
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
  it("goes on in the same chat: the next run resumes the chat's Claude Code session in the same folder, and the chat file keeps both turns", async () => {
    const record = path.join(scratch, "runs.jsonl");
    vi.stubEnv("FAKE_CLAUDE_RUN_RECORD", record);
    const { id } = await start([{ say: "Found a lifter." }, { call: "submit_proposal", args: { proposal: PROPOSAL } }], "the rod lifts");
    const first = await follow();
    await expect(start([{ say: "It lifts 25 mm." }], "how far does it lift?", { chat: randomUUID(), find: false })).rejects.toBeInstanceOf(AiRunNotFoundError);

    // Another model and effort for this turn: the session goes on with them.
    await willPlay([{ say: "It lifts 25 mm." }]);
    const next = await runs.start(held, "how far does it lift?", { model: "claude-sonnet-5-5", effort: "low", ask: false }, { chat: id, find: false });
    expect(next.id).toBe(id);
    const second = (await follow()).slice(first.length);
    await settled();

    expect(kinds(second)).toEqual(["turn", "text", "end"]);
    expect(second[0]).toMatchObject({ type: "turn", message: "how far does it lift?", find: false, model: "claude-sonnet-5-5" });
    // Times count from the start of the chat, so the second turn's come after the first's.
    expect(second[0]!.at!).toBeGreaterThanOrEqual(first.at(-1)!.at!);
    const [one, two] = await records(record);
    expect(one!.resume).toBeNull();
    expect(two!.resume).toBe(sessionIn(first));
    expect(two!.cwd).toBe(one!.cwd);
    expect(path.basename(one!.cwd)).toBe(id);
    // Claude Code remembers the chat itself, so only the timeline now and the new words go.
    expect(two!.prompt).not.toContain("The chat so far:");
    expect(two!.prompt).toMatch(/^The timeline now: nothing accepted yet, so it plays your draft from proposal p001: 1 steps/);
    expect(two!.prompt).toMatch(/Now: The engineer says: how far does it lift\?$/);
    await vi.waitFor(async () => expect((await readChat(workspace, "infeed", id)).events).toEqual([...first, ...second]), { timeout: 10_000 });
    // Each turn's usage line counts only its own turn, though Claude Code's totals go on.
    const [lineOne, lineTwo] = await usageLines();
    expect(lineTwo!.usd).toBeGreaterThan(0);
    expect(lineTwo!.usd).toBeLessThan(lineOne!.usd);
  });

  it("starts a new session from the chat so far when the old one can't go on, without an error", async () => {
    const { record, id, first } = await firstTurn();
    // Claude Code lost the session, such as on another computer.
    await rm(path.join(scratch, "sessions"), { recursive: true });
    await mkdir(path.join(scratch, "sessions"));

    await start([{ say: "It lifts 25 mm." }], "how far does it lift?", { chat: id, find: false });
    const second = (await follow()).slice(first.length);
    await settled();
    expect(kinds(second)).toEqual(["turn", "text", "end"]);
    expect(second.at(-1)).toMatchObject({ end: "done" });
    const [, asked] = await records(record);
    expect(asked!.resume).toBeNull();
    expect(asked!.prompt).toContain("The chat so far:");
    expect(asked!.prompt).toContain("You said: Found a lifter.");
    expect(asked!.prompt).toMatch(/Now: The engineer says: how far does it lift\?$/);
    // The new session is the chat's from now on.
    const renewed = sessionIn(second);
    expect(renewed).toBeDefined();
    expect(renewed).not.toBe(sessionIn(first));
    await start([{ say: "Yes." }], "sure?", { chat: id, find: false });
    await follow();
    await settled();
    expect((await records(record))[2]!.resume).toBe(renewed);
  });

  it("goes on in the chat the page shows after the helper started again", async () => {
    const { record, id, first } = await firstTurn();

    // Kinemate starts again: a new helper, the same files.
    runs = helper();
    const shown = await runs.news(infeed());
    expect(shown.run).toMatchObject({ id, ended: true, hint: "the rod lifts" });
    expect(shown.events).toEqual(first);
    const next = await start([{ say: "It lifts 25 mm." }], "how far does it lift?", { chat: id, find: false });
    expect(next.id).toBe(id);
    const all = await follow();
    await settled();
    expect(kinds(all.slice(first.length))).toEqual(["turn", "text", "end"]);
    await vi.waitFor(async () => expect((await readChat(workspace, "infeed", id)).events).toEqual(all), { timeout: 10_000 });
    expect((await listChats(workspace, "infeed")).map((chat) => chat.id)).toEqual([id]);
    expect((await records(record))[1]!.resume).toBe(sessionIn(first));

    // A helper that starts again also goes on with a chat the page names, without asking for news first.
    runs = helper();
    await start([{ say: "Yes." }], "sure?", { chat: id, find: false });
    expect(kinds((await follow()).slice(all.length))).toEqual(["turn", "text", "end"]);
  });

  it("shows the chat to every window that asks after a restart, also when they ask at the same moment", async () => {
    const { id } = await firstTurn();
    runs = helper();
    const windows = await Promise.all([runs.news(infeed()), runs.news(infeed()), runs.news(infeed())]);
    expect(windows.map((news) => news.run?.id)).toEqual([id, id, id]);
  });

  it("shows the chat once the workspace can be read again, such as on a network drive that was away", async () => {
    const { id } = await firstTurn();
    runs = helper();
    await rename(root, `${root} away`);
    expect((await runs.news(infeed())).run).toBeNull();
    await rename(`${root} away`, root);
    expect((await runs.news(infeed())).run?.id).toBe(id);
  });

  it("starts with no chat in a workspace made anew in the folder of one that was deleted by hand", async () => {
    const { id } = await firstTurn();
    expect((await runs.news(infeed())).run).toMatchObject({ id });
    await rm(root, { recursive: true, maxRetries: 5 });
    ({ root, workspace, held } = await makeLine(scratch));
    expect((await runs.news(infeed())).run).toBeNull();
  });

  it("starts with no chat on a module made anew in the folder of a deleted one, now and after the helper started again", async () => {
    const { id: old } = await firstTurn();
    await rm(modulePaths(root, "infeed").root, { recursive: true, maxRetries: 5 });
    await addModule(root, "Infeed");
    expect((await runs.news(infeed())).run).toBeNull();
    // Kinemate starts again, as on a teammate's computer, where only the files say what is what.
    runs = helper();
    expect((await runs.news(infeed())).run).toBeNull();
    expect(await listChats(workspace, "infeed")).toEqual([]);
    await expect(runs.openChat(infeed(), old)).rejects.toThrow(ChatNotFoundError);
  });

  it("opens a past chat again as the chat here, wakes a page that waits, and the next message goes on in it", async () => {
    const { record, id: older, first } = await firstTurn();
    const { id: newer } = await start([{ say: "A second chat." }], "the belt runs");
    const second = await follow();
    await settled();
    expect(newer).not.toBe(older);

    // A page that knows everything of the newer chat waits for news; opening the older one is news.
    const waiting = runs.news(infeed(), { after: second.length, run: newer, waitMs: 5_000 });
    const asked = Date.now();
    await runs.openChat(infeed(), older);
    const shown = await waiting;
    expect(Date.now() - asked).toBeLessThan(2_000);
    expect(shown.run).toMatchObject({ id: older, ended: true, hint: "the rod lifts" });
    expect(shown.events).toEqual(first);
    // Opening the chat that shows already changes nothing.
    await runs.openChat(infeed(), older);

    const next = await start([{ say: "It lifts 25 mm." }], "how far does it lift?", { chat: older, find: false });
    expect(next.id).toBe(older);
    expect(kinds((await follow()).slice(first.length))).toEqual(["turn", "text", "end"]);
    await settled();
    expect((await records(record)).at(-1)!.resume).toBe(sessionIn(first));
    await expect(runs.openChat(infeed(), "no such chat")).rejects.toBeInstanceOf(ChatNotFoundError);
  });

  it("opens no past chat while a turn goes on", async () => {
    const { id: older } = await start([{ say: "Found a lifter." }], "the rod lifts");
    await follow();
    await settled();
    const { id: going } = await start([{ say: "Looking" }, { hang: true }], "the belt runs");
    await expect(runs.openChat(infeed(), older)).rejects.toBeInstanceOf(AiRunBusyError);
    expect((await runs.news(infeed())).run?.id).toBe(going);
    await settled();
  });

  it("tells every turn the timeline now, as the engineer left it", async () => {
    const record = path.join(scratch, "runs.jsonl");
    vi.stubEnv("FAKE_CLAUDE_RUN_RECORD", record);
    await savedMotion();
    const [step] = PROPOSAL.cycle;
    await changeMotion(held, [{ change: "step", step: { ...step!, do: "move", group: "stop1", to: 20, time: 0.4, by: "you", profile: "air" } as never }]);

    await start([{ say: "It moves 20 mm." }], "what moves?", { find: false });
    await follow();
    await settled();
    const [, asked] = await prompts(record);
    expect(asked).toMatch(/^The timeline now \(motion.json, accepted from proposal p001\): 1 steps, a cycle of 0.4 s.\n- s1: Stopper \(stop1\) moves from 0 to 20 mm \(travel 0 to 25 mm\); first; 0.4 s, at 0 to 0.4 s; air profile; set by the engineer\n/);
  });

  describe("a timeline the chat was told before", () => {
    const whole = /^The timeline now \(motion\.json[^\n]*\n- s1: Stopper \(stop1\) moves/;
    let record: string;
    beforeEach(async () => {
      record = path.join(scratch, "runs.jsonl");
      vi.stubEnv("FAKE_CLAUDE_RUN_RECORD", record);
      await savedMotion();
    });
    /** Sends `message`, in the chat `chat` when there is one, and gives the chat and what its run was told. */
    const ask = async (message: string, chat?: string, steps: Step[] = [{ say: "Yes." }]) => {
      const { id } = await start(steps, message, { find: false, ...(chat && { chat }) });
      await follow();
      await settled();
      return { id, asked: (await prompts(record)).at(-1)! };
    };

    it("goes as one line while it is the same, and whole again once it changed", async () => {
      const { id, asked: first } = await ask("what moves?");
      expect(first).toMatch(whole);
      const { asked: again } = await ask("sure?", id);
      expect(again).toMatch(/^The timeline now: exactly the one you were last given in this chat[^\n]*\n\n/);
      expect(again).not.toContain("- s1:");
      // The cycle tool can't give the saved proposal again, so it always goes whole.
      expect(again).toContain("What moves in this machine, from the module's newest saved proposal");
      expect(again).toMatch(/Now: The engineer says: sure\?$/);

      await changeMotion(held, [{ change: "step", step: { ...PROPOSAL.cycle[0]!, do: "move", group: "stop1", to: 20, time: 0.4, by: "you", profile: "air" } as never }]);
      expect((await ask("and now?", id)).asked).toMatch(/^The timeline now \(motion\.json[^\n]*\n- s1: Stopper \(stop1\) moves from 0 to 20 mm/);
    });

    it("goes whole while a draft waits beside it, as the cycle tool gives only the draft then", async () => {
      const { id } = await ask("slower", undefined, [{ call: "submit_proposal", args: { proposal: { ...PROPOSAL, cycle: [{ ...PROPOSAL.cycle[0]!, time: 0.9 }] } } }]);
      for (const message of ["which is faster?", "sure?"]) {
        const { asked } = await ask(message, id);
        expect(asked).toMatch(whole);
        expect(asked).toContain("Your newest draft, proposal p002, not accepted yet");
      }
    });
  });

  describe("the first turn after one that was cut off", () => {
    const whole = /\n\nThe timeline now \(motion\.json[^\n]*\n- s1: Stopper \(stop1\) moves/;
    const stopped = /^The engineer stopped your last turn before it was done\. What you had not handed in by then is gone, .+ The timeline now, below, is the true state, /;
    /** Slower, and back down, in one change. */
    const twoSteps = { call: "change_steps", args: { changes: [{ step: "s1", time: 0.9, why: "It is slow." }], add: [{ id: "s2", do: "move", group: "stop1", to: 0, start: { after: "s1" }, time: 0.5, why: "Lets it go." }] } };
    let record: string;
    beforeEach(() => {
      record = path.join(scratch, "runs.jsonl");
      vi.stubEnv("FAKE_CLAUDE_RUN_RECORD", record);
    });
    /** Sends a message that plays `steps`, in the chat `chat` when there is one, to its end. Gives the chat, what the run was told and what happened. */
    const turn = async (steps: Step[], chat?: string, onEvent?: Parameters<typeof follow>[0]) => {
      const { id } = await start(steps, "slower", { find: false, ...(chat && { chat }) });
      const events = await follow(onEvent);
      await settled();
      return { id, told: (await prompts(record)).at(-1)!, events: events.slice(events.findLastIndex((event) => event.type === "turn")) };
    };
    const stepsNow = async () => (await readMotion(root, "infeed"))!.steps.map(({ id, time }) => [id, time]);

    it("is told so once, by how it ended, with the whole timeline", async () => {
      await savedMotion();
      const { id } = await turn([{ say: "Yes." }]);
      await start([{ say: "Looking" }, { hang: true }], "slower", { find: false, chat: id });
      await vi.waitFor(async () => expect(kinds((await runs.news(infeed())).events).slice(-2)).toContain("text"), { timeout: 10_000 });
      runs.stop(infeed(), id);
      await follow();
      await settled();
      const after = await turn([{ crash: "It broke." }], id);
      expect(after.told).toMatch(stopped);
      expect(after.told).toMatch(whole);
      expect(after.events.at(-1)).toMatchObject({ type: "end", end: "failed" });

      const again = await turn([{ say: "Yes." }], id);
      expect(again.told).toMatch(/^Your last turn was cut off before it was done, /);
      expect(again.told).toMatch(whole);
      // That one was done, so nothing is said any more, and the timeline it told still stands.
      expect((await turn([{ say: "Yes." }], id)).told).toMatch(/^The timeline now: exactly the one you were last given/);

      // Kinemate closes in the middle of the work and starts again.
      await start([{ say: "Looking" }, { hang: true }], "slower", { find: false, chat: id });
      await settled();
      runs = helper();
      expect((await turn([{ say: "Yes." }], id)).told).toMatch(/^Your last turn was cut off /);
    });

    it("has a change whole when it went in just before the stop, though Kinora never heard so", async () => {
      await savedMotion();
      await saveSettings({ askBeforeChange: false });
      let stops = true;
      runs = helper({
        inTurn: async (_, work) => {
          const done = await work();
          const { run } = await runs.news(infeed());
          if (stops) runs.stop(infeed(), run!.id);
          return done;
        },
      });
      const { id, events } = await turn([twoSteps, { say: "Done." }]);
      expect(events.find((event) => event.type === "end")).toMatchObject({ end: "stopped" });
      expect(events.find((event) => event.type === "change-end")).toMatchObject({ result: "applied" });
      expect(await stepsNow()).toEqual([["s1", 0.9], ["s2", 0.5]]);
      stops = false;
      const { told } = await turn([{ say: "Yes." }], id);
      expect(told).toMatch(stopped);
      expect(told).toMatch(/\n- s1: Stopper \(stop1\) moves [^\n]*0\.9 s[^\n]*\n- s2: Stopper \(stop1\) moves/);
    });

    it("has nothing of a change that waited for you, and the timeline whole though it is the one she knew", async () => {
      await savedMotion();
      const { id } = await turn([{ say: "Yes." }]);
      const { events } = await turn([twoSteps, { say: "Done." }], id, (event, run) => event.type === "change" && runs.stop(infeed(), run));
      expect(events.find((event) => event.type === "change-end")).toMatchObject({ result: "no-answer" });
      expect(await stepsNow()).toEqual([["s1", 0.3]]);
      const { told } = await turn([{ say: "Yes." }], id);
      expect(told).toMatch(stopped);
      expect(told).toMatch(whole);
      expect(told).not.toContain("- s2:");
    });

    it("has none of the parts of a long proposal, and can't hand them in any more", async () => {
      const part = { call: "submit_proposal", args: { proposal: PROPOSAL, more: true } };
      const { id } = await turn([part, { say: "The first part is in." }, { hang: true }], undefined, (event, run) => event.type === "text" && runs.stop(infeed(), run));
      expect(await listProposals(root, "infeed")).toEqual([]);
      const { told, events } = await turn([{ call: "submit_proposal" }], id);
      expect(told).toMatch(/^The engineer stopped .+ also the parts of a long proposal .+ Nothing is on the timeline yet, and what the engineer writes now counts more/);
      expect(events.find((event) => event.type === "tool-end")).toMatchObject({ failed: true, why: expect.stringContaining("There is nothing to hand in.") });
      expect(await listProposals(root, "infeed")).toEqual([]);
    });
  });

  it("gives a run going on the check of the motion as the engineer changes it, and the next turn reads the change too", async () => {
    const record = path.join(scratch, "runs.jsonl");
    vi.stubEnv("FAKE_CLAUDE_RUN_RECORD", record);
    await savedMotion();
    const up = "Stopper (stop1) starts the cycle at 25 mm";

    // While Kinora waits for an answer, the engineer starts the stopper up, by hand.
    await start([{ call: "ask_engineer", args: { question: "Ready?", options: ["Yes", "No"] } }], "wait", { find: false });
    await follow(async (event, run) => {
      if (event.type !== "question") return;
      expect(await runCheck()).not.toContain(up);
      const motion = (await readMotion(root, "infeed"))!;
      await changeMotion(held, [{ change: "found", belts: motion.belts, groups: motion.groups.map((group) => ({ ...group, startsAt: 25 })), stations: motion.stations }]);
      await runs.workChanged(infeed());
      expect(await runCheck()).toContain(up);
      runs.answer(infeed(), run, event.id, "Yes");
    });
    await settled();

    await start([{ say: "It starts up." }], "where does it start?", { find: false });
    await follow();
    await settled();
    expect((await prompts(record)).at(-1)).toContain(up);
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
    expect(firstAsked).toBe("Now: Find what moves in this machine.");
    expect(asked).toMatch(/^The timeline now: nothing accepted yet, so it plays your draft from proposal p001: [^\n]*\n- s1: Stopper \(stop1\) moves from 0 to 25 mm/);
    expect(asked).toContain("\n\nWhat moves in this machine, from the module's newest saved proposal p001: ");
    expect(asked).not.toContain("The chat so far:");
  });

  it("rewinds the chat to an earlier message, stopping Kinora first, and keeps one chat without the turns after it", async () => {
    const { record, id, first } = await firstTurn();
    await start([{ say: "Looking" }, { call: "ask_engineer", args: { question: "Which rod?" } }], "how far does it lift?", { chat: id, find: false });
    await vi.waitFor(async () => expect(kinds((await runs.news(infeed())).events)).toContain("question"), { timeout: 10_000 });

    // A message that isn't in the chat is refused, and Kinora goes on.
    await expect(start([], "x", { chat: id, find: false, from: 5 })).rejects.toBeInstanceOf(AiRunNotFoundError);
    expect((await runs.news(infeed())).run?.ended).toBe(false);

    // Kinora still waits on you: the rewind stops it, then sends the edited message.
    const rewound = await start([{ say: "About 25 mm up." }], "how high does it lift?", { chat: id, find: false, from: 1 });
    expect(rewound.id).not.toBe(id);
    const after = await follow();
    await settled();

    // The kept turn stays, without its old session.
    const kept = first.filter((event) => event.type !== "session");
    expect(after.slice(0, kept.length)).toEqual(kept);
    expect(kinds(after.slice(kept.length))).toEqual(["turn", "text", "end"]);
    expect(after[kept.length]).toMatchObject({ type: "turn", message: "how high does it lift?" });
    const [one, two, three] = await records(record);
    const asked = three!.prompt;
    expect(asked).toContain("You said: Found a lifter.");
    expect(asked).not.toContain("how far does it lift?");
    // Claude Code forgets the cut turns too: a new session in the rewound chat's own folder.
    expect(two!.resume).toBe(sessionIn(first));
    expect(three!.resume).toBeNull();
    expect(three!.cwd).not.toBe(one!.cwd);
    expect(path.basename(three!.cwd)).toBe(rewound.id);
    expect(after.filter((event) => event.type === "session").map((event) => (event as { id: string }).id)).not.toContain(sessionIn(first));
    // The old chat's session and folder went with its file.
    expect(forgotten.map(([session]) => session)).toEqual([sessionIn(first)]);
    expect(await readdir(chatsFolder())).toEqual([rewound.id]);
    await vi.waitFor(async () => expect((await readChat(workspace, "infeed", rewound.id)).events).toEqual(after), { timeout: 10_000 });
    expect((await listChats(workspace, "infeed")).map((chat) => chat.id)).toEqual([rewound.id]);
    expect((await usageLines()).map((line) => line.ended)).toEqual(["done", "stopped", "done"]);

    await expect(start([], "x", { chat: rewound.id, find: false, from: 5 })).rejects.toBeInstanceOf(AiRunNotFoundError);
    const again = await start([{ say: "A lifter." }], "what moves?", { chat: rewound.id, find: false, from: 0 });
    expect(kinds(await follow())).toEqual(["turn", "text", "end"]);
    await settled();
    expect((await listChats(workspace, "infeed")).map((chat) => chat.id)).toEqual([again.id]);
  });

  it("keeps the whole chat when an edited message can't start, here and after Kinemate starts again", async () => {
    let connect = codexWithKey;
    const { id } = await firstTurn();
    await start([{ say: "It lifts 25 mm." }], "how far?", { chat: id, find: false });
    await follow();
    await settled();
    const whole = await readChat(workspace, "infeed", id);

    // Kinemate starts again, with an AI that can't start on the model picked now.
    runs = helper({ setup: () => connect() });
    for (const from of [1, 0]) {
      await expect(runs.start(held, "how high?", NO_PRICE, { chat: id, find: false, from })).rejects.toThrow("No price is known for");
      expect(await runs.news(infeed())).toMatchObject({ run: { id, ended: true }, events: whole.events });
      expect(await readChat(workspace, "infeed", id)).toEqual(whole);
      // Nothing of the try stays beside it, and Claude Code still has the chat's session.
      expect((await listChats(workspace, "infeed")).map((chat) => chat.id)).toEqual([id]);
      expect(await readdir(chatsFolder())).toEqual([id]);
      expect(forgotten).toEqual([]);
    }

    // You put the setting right and go on in the chat: the next start of Kinemate still has all of it.
    connect = fakeClaude;
    await start([{ say: "It takes 2 s." }], "how long?", { chat: id, find: false });
    await follow();
    await settled();
    runs = helper();
    const shown = await runs.news(infeed());
    expect(shown.run?.id).toBe(id);
    expect(shown.events.flatMap((event) => (event.type === "turn" ? [event.message] : []))).toEqual(["the rod lifts", "how far?", "how long?"]);
  });

  it("tells a page that waits when Kinora starts to write motion, and when that is over, with no event in the chat", async () => {
    const { id } = await start([{ writes: "submit_proposal", pieces: 10, every: 50 }, { say: "Done." }], "the rod lifts");
    let { run, next } = await runs.news(infeed());
    while (!run?.writing) ({ run, next } = await runs.news(infeed(), { after: next, run: id, waitMs: 10_000 }));
    // The page knows now, so its next question waits until it changes.
    const over = await runs.news(infeed(), { after: next, run: id, writing: true, waitMs: 10_000 });
    expect(over.run?.writing).toBeUndefined();
    expect(kinds(await follow())).toEqual(["turn", "text", "end"]);
    await settled();
  });

  it("still has the whole chat when Kinemate closes while an edited message starts", async () => {
    const { id } = await firstTurn();
    const whole = await readChat(workspace, "infeed", id);
    const launch = vi.fn(() => new Promise<never>(() => {}));
    runs = helper({ launch });
    void runs.start(held, "the rod turns", undefined, { chat: id, from: 0 });
    await vi.waitFor(() => expect(launch).toHaveBeenCalled(), { timeout: 10_000 });
    // The page already shows one chat, the edited one.
    const edited = (await runs.news(infeed())).run?.id;
    expect(edited).not.toBe(id);
    expect((await runs.chats(workspace, "infeed")).map((chat) => chat.id)).toEqual([edited]);

    // The next start finds the run's folder as a helper that no longer runs left it, once its first note is written: a
    // copy, because Windows doesn't rename a folder while anything in it is open.
    const own = await runFolders();
    const folder = path.join(scratch, "home", "cache", "runs", own[0]!);
    await vi.waitFor(async () => expect(await readdir(folder)).toContain("note.json"));
    await cp(folder, folder.replace(/-[0-9a-f]{12}-/, "-000000000000-"), { recursive: true });
    await helper().closeLeftovers();
    expect(await runFolders()).toEqual(own);
    expect(await readChat(workspace, "infeed", id)).toEqual(whole);
    expect(forgotten).toEqual([]);
  });

  it("deletes a chat with its Claude Code session and folder, and doesn't show it again", async () => {
    const { id } = await start([{ say: "Found a lifter." }], "the rod lifts");
    const events = await follow();
    await settled();
    expect(await readdir(chatsFolder())).toEqual([id]);
    await runs.deleteChat(infeed(), workspace, id);
    expect(forgotten).toEqual([[sessionIn(events), path.join(chatsFolder(), id)]]);
    expect(await readdir(chatsFolder())).toEqual([]);
    expect(await listChats(workspace, "infeed")).toEqual([]);
    expect(await runs.news(infeed())).toEqual({ run: null, events: [], next: 0, waiting: [] });
  });

  it("lets a chat be deleted or go on, never both at once", async () => {
    const { id } = await start([{ say: "Found a lifter." }], "the rod lifts");
    await follow();
    await settled();
    const script = path.join(scratch, "again.json");
    await writeFile(script, JSON.stringify({ steps: [{ say: "Still a lifter." }] }));
    vi.stubEnv("FAKE_CLAUDE_SCRIPT", script);
    // The delete has checked the chat ended and waits; the next message comes in that moment.
    const deleting = runs.deleteChat(infeed(), workspace, id);
    const going = runs.start(held, "and now?", undefined, { chat: id, find: false });
    const [deleted, went] = await Promise.allSettled([deleting, going]);
    await runs.stopAll();
    expect([deleted.status, went.status].sort()).toEqual(["fulfilled", "rejected"]);
    if (went.status === "fulfilled") expect(await readdir(chatsFolder())).toEqual([id]);
  });

  it("refuses a message with no words that doesn't ask to find what moves", async () => {
    await expect(start([], "  ", { find: false })).rejects.toBeInstanceOf(EmptyMessageError);
  });
});

describe("Kinora's changes to the motion", () => {
  const timeOf = async (id: string) => (await readMotion(root, "infeed"))?.steps.find((step) => step.id === id)?.time;
  const faster = (time: number) => ({ call: "change_steps", args: { changes: [{ step: "s1", time, why: "The cylinder is quick." }] } });

  it("shows a change card, waits for Accept, makes it, and Undo takes it back; the chosen steps reach Kinora", async () => {
    await savedMotion();
    const record = path.join(scratch, "runs.jsonl");
    vi.stubEnv("FAKE_CLAUDE_RUN_RECORD", record);
    const { id } = await start([faster(0.2)], "make it faster", { find: false, steps: [{ id: "s1", words: "Stopper moves up" }] });
    const events = await follow((event, run) => event.type === "change" && runs.decide(infeed(), run, event.id, true));
    await settled();

    expect(events[0]).toMatchObject({ type: "turn", steps: [{ id: "s1", words: "Stopper moves up" }] });
    const [prompt] = await prompts(record);
    expect(prompt).toContain("The engineer chose this step on the timeline");
    expect(kinds(events)).toEqual(["turn", "tool", "change", "change-end", "tool-end", "end"]);
    expect(events.find((event) => event.type === "change")).toMatchObject({ ask: true, why: "The cylinder is quick.", steps: [{ id: "s1", before: { time: 0.3 }, after: { time: 0.2, by: "kinora" } }] });
    expect(events.find((event) => event.type === "change-end")).toMatchObject({ result: "applied" });
    expect(await timeOf("s1")).toBe(0.2);
    // No new proposal: the change went into the motion.
    expect(await listProposals(root, "infeed")).toHaveLength(1);

    await runs.undo(held, workspace, id);
    expect(await timeOf("s1")).toBe(0.3);
    await vi.waitFor(async () => expect((await readChat(workspace, "infeed", id)).events.at(-1)).toMatchObject({ type: "undone", ids: ["1.c1"] }), { timeout: 10_000 });
    await expect(runs.undo(held, workspace, id)).rejects.toThrow("no change of Kinora's left to undo");
  });

  it("changes the motion a restore brought back, and tells Kinora nothing of a proposal from after that version", async () => {
    await savedMotion();
    await saveVersion(held);
    await start([{ call: "submit_proposal", args: { proposal: { ...PROPOSAL, cycle: PROPOSAL.cycle.map((step) => ({ ...step, time: 6 })) } } }]);
    await follow();
    await settled();
    await acceptProposal(held, "p002");
    await restoreVersion(held, "v001");

    const record = path.join(scratch, "runs.jsonl");
    vi.stubEnv("FAKE_CLAUDE_RUN_RECORD", record);
    await start([faster(0.2)], "faster", { find: false });
    const events = await follow((event, run) => event.type === "change" && runs.decide(infeed(), run, event.id, true));
    await settled();
    expect(events.find((event) => event.type === "change-end")).toMatchObject({ result: "applied" });
    expect(await timeOf("s1")).toBe(0.2);
    const [asked] = await prompts(record);
    expect(asked).toContain("saved proposal p001: ");
    expect(asked).not.toContain("p002");
  });

  it("asks before a change to a group too, makes it in the motion, and Undo puts the group back", async () => {
    await savedMotion();
    const pushes = { call: "change_group", args: { id: "stop1", change: { carries: { from: 5, way: "pushes" } }, why: "It pushes the part off." } };
    const { id } = await start([pushes], "it pushes", { find: false });
    const events = await follow((event, run) => event.type === "change" && runs.decide(infeed(), run, event.id, true));
    await settled();
    expect(events.find((event) => event.type === "change")).toMatchObject({ ask: true, steps: [], groups: [{ id: "stop1", before: {}, after: { carries: { from: 5, way: "pushes" } } }] });
    expect(events.find((event) => event.type === "change-end")).toMatchObject({ result: "applied", groups: [{ id: "stop1" }] });
    const carries = async () => (await readMotion(root, "infeed"))?.groups.find((group) => group.id === "stop1");
    expect(await carries()).toMatchObject({ carries: { from: 5, way: "pushes" } });
    await runs.undo(held, workspace, id);
    expect(await carries()).not.toHaveProperty("carries");
  });

  it("makes no change you accept once a step it touches changed while its card waited", async () => {
    await savedMotion();
    await start([faster(0.2)], "faster", { find: false });
    // Your edit, sent before the card showed: the stopper goes only 20 mm now.
    await refusedAfter(async () => {
      const motion = await readMotion(root, "infeed");
      await changeMotion(held, [{ change: "step", step: { ...motion!.steps[0]!, to: 20, by: "you" } as never }]);
    });
    const s1 = (await readMotion(root, "infeed"))?.steps[0];
    expect(s1).toMatchObject({ to: 20, time: 0.3 });
  });

  /** Imports another STEP file, and with `update` puts the module on it with its work carried over. */
  const nextFile = async (update = false) => {
    const { revision } = await importStep(held, { name: "next.stp", body: Readable.from([Buffer.from("ISO-10303-21;\r\n/* next */\r\nEND-ISO-10303-21;\r\n")]) }, undefined, { waits: update });
    if (update) await updateRevision(held, revision.id, (machine) => machine);
  };

  it("makes no change you accept once the module was updated to another STEP file, whose parts Kinora didn't look at", async () => {
    await savedMotion();
    await start([faster(0.2)], "faster", { find: false });
    await refusedAfter(() => nextFile(true), "has changed to another version or STEP file");
    expect(await timeOf("s1")).toBe(0.3);
  });

  it("undoes a change after a plain import, and never after an update or a restore: its parts have other names there", async () => {
    await savedMotion();
    await saveSettings({ askBeforeChange: false });
    // A plain import leaves its Undo, as ever.
    const { id } = await start([faster(0.2)], "faster", { find: false });
    await follow();
    await settled();
    await nextFile();
    await runs.undo(held, workspace, id);
    expect(await timeOf("s1")).toBe(0.3);

    // Back on the first file, as by importing it again.
    await showRevision(held, "rev01");
    await start([faster(0.1)], "faster", { chat: id, find: false });
    await follow();
    await settled();
    await saveVersion(held);
    await restoreVersion(held, "v001");
    await expect(runs.undo(held, workspace, id)).rejects.toThrow("Not undone: Kinora made this change on an earlier version or STEP file.");
    expect(await timeOf("s1")).toBe(0.1);

    // What it changes from here on can be undone again, one by one.
    const again = await start([faster(0.4)], "slower", { chat: id, find: false });
    const events = await follow();
    await settled();
    expect(events.findLast((event) => event.type === "change-end")).toMatchObject({ result: "applied", mark: expect.any(String) });
    await expect(runs.undo(held, workspace, again.id)).rejects.toThrow(UndoOutdatedError);
    await runs.undo(held, workspace, again.id, "3.c1");
    expect(await timeOf("s1")).toBe(0.1);
  });

  it("leaves the motion as it was when you reject, and tells Kinora", async () => {
    await savedMotion();
    await start([faster(0.2)], "faster", { find: false });
    const events = await rejected();
    expect(events.find((event) => event.type === "tool-end")).toMatchObject({ failed: false });
    expect(await timeOf("s1")).toBe(0.3);
  });

  it("with Ask before off, makes each change at once, and Undo all refuses when you changed a step since", async () => {
    await savedMotion();
    await saveSettings({ askBeforeChange: false });
    const { id } = await start([faster(0.2), faster(0.1)], "faster", { find: false });
    const events = await follow();
    await settled();
    expect(events.filter((event) => event.type === "change").map((event) => event.type === "change" && event.ask)).toEqual([false, false]);
    expect(await timeOf("s1")).toBe(0.1);

    // Undo of the first alone would lose the second: refused.
    await expect(runs.undo(held, workspace, id, "1.c1")).rejects.toThrow(UndoClashError);
    const motion = await readMotion(root, "infeed");
    await changeMotion(held, [{ change: "step", step: { ...motion!.steps[0]!, time: 0.5, by: "you" } }]);
    await expect(runs.undo(held, workspace, id)).rejects.toThrow("Not undone: Stopper changed after Kinora's change");
    expect(await timeOf("s1")).toBe(0.5);

    await changeMotion(held, [{ change: "step", step: { ...motion!.steps[0]! } }]);
    await runs.undo(held, workspace, id);
    expect(await timeOf("s1")).toBe(0.3);
  });

  it("makes no change once you stopped its run, even one on its way to the motion", async () => {
    await savedMotion();
    await saveSettings({ askBeforeChange: false });
    // You press Stop just as the change waits its turn in the module's queue.
    runs = helper({
      inTurn: async (_, work) => {
        const { run } = await runs.news(infeed());
        runs.stop(infeed(), run!.id);
        return work();
      },
    });
    await start([faster(0.2)], "faster", { find: false });
    const events = await follow();
    await settled();
    expect(events.some((event) => event.type === "change-end" && event.result === "applied")).toBe(false);
    expect(await timeOf("s1")).toBe(0.3);
  });

  it("shows no card for a change that was still worked out as its run ended", async () => {
    await savedMotion();
    let hand: RunSettings["onChange"];
    runs = helper({
      launch: async (settings, connection) => {
        hand = settings.onChange;
        return startRun(settings, connection);
      },
    });
    await start([], "faster", { find: false });
    await follow();
    await settled();
    expect(await hand!("c1", { format: 1, why: "Not needed.", steps: [{ id: "s1", step: null }] }, new AbortController().signal)).toBeNull();
    const { events } = await runs.news(infeed());
    expect(events.at(-1)?.type).toBe("end");
    expect(await timeOf("s1")).toBe(0.3);
  });

  it("gives a run going on the check of the motion after Undo", async () => {
    await savedMotion();
    await saveSettings({ askBeforeChange: false });
    const pushes = { call: "change_group", args: { id: "stop1", change: { carries: { from: 5, way: "pushes" } }, why: "It pushes the part off." } };
    const ready = { call: "ask_engineer", args: { question: "Ready?", options: ["Yes", "No"] } };
    const { id } = await start([pushes, ready], "it pushes", { find: false });
    await follow(async (event, run) => {
      if (event.type !== "question") return;
      expect(await runCheck()).toContain("pushes what it meets");
      await runs.undo(held, workspace, id);
      expect(await runCheck()).not.toContain("pushes what it meets");
      runs.answer(infeed(), run, event.id, "Yes");
    });
  });
});

describe("Kinora's changes to the showcase tour", () => {
  const shot = (id: string, at: number, seconds: number): TourShot => ({ id, title: id, from: [1, 0, 0], move: "hold", at, seconds });
  /** The tour as the page made it from the motion: the helper can't make it itself. */
  const line: SentLine = { tour: { id: FIRST_TOUR, name: "Showcase tour" }, shots: [shot("whole", 0, 6), shot("stopper", 8, 5)], shown: { stopper: { start: { position: [4000, 0, 0], target: [0, 0, 0] }, end: { position: [3000, 0, 0], target: [0, 0, 0] } } } };
  const shorter = (seconds: number, id = "stopper") => ({ call: "change_shots", args: { changes: [{ shot: id, seconds, why: "Shorter." }] } });
  const tour = async () => (await readLook(root, "infeed")).tours?.[0]?.shots?.map(({ id, seconds }) => [id, seconds]);
  /** The camera line of the run that goes on, as the tool box's `camera_line` tool reads it. */
  const runLine = async () => JSON.parse(await readFile(path.join(scratch, "home", "cache", "runs", (await runFolders())[0]!, "camera.json"), "utf8")) as CameraLine;

  beforeEach(filmedMotion);

  it("shows a change card, waits for Accept, writes the whole tour down, and Undo makes it the automatic one again; the chosen shots reach Kinora", async () => {
    const record = path.join(scratch, "runs.jsonl");
    vi.stubEnv("FAKE_CLAUDE_RUN_RECORD", record);
    const { id } = await start([shorter(3)], "shorter", { find: false, line, shots: [{ shot: "stopper", words: "Shot 2: stopper" }] });
    const events = await follow(async (event, run) => {
      if (event.type !== "change") return;
      expect(await runLine()).toMatchObject({ made: true, shots: [{ number: 1, id: "whole" }, { number: 2, id: "stopper", starts: 8, ends: 13, shown: line.shown.stopper }] });
      expect(await tour()).toBeUndefined();
      runs.decide(infeed(), run, event.id, true);
    });
    await settled();

    expect(events[0]).toMatchObject({ type: "turn", shots: [{ shot: "stopper", words: "Shot 2: stopper" }] });
    expect(events[0]).not.toHaveProperty("line");
    const [prompt] = await prompts(record);
    expect(prompt).toContain("The engineer chose this shot of the showcase tour");
    expect(prompt).toContain('"number": 2');
    expect(events.find((event) => event.type === "change")).toMatchObject({ ask: true, why: "Shorter.", steps: [], shots: [{ id: "stopper", before: { seconds: 5 }, after: { seconds: 3 }, stood: line.shown.stopper, lasts: { before: 5, after: 3 } }] });
    expect(events.find((event) => event.type === "change-end")).toMatchObject({ result: "applied", shots: [{ id: "stopper", stood: line.shown.stopper }], made: [{ id: "whole" }, { id: "stopper", seconds: 5 }] });
    expect(await tour()).toEqual([["whole", 6], ["stopper", 3]]);

    await runs.undo(held, workspace, id);
    expect(await tour()).toBeUndefined();
  });

  it("leaves the tour as it was when you reject", async () => {
    await start([shorter(3)], "shorter", { find: false, line });
    await rejected();
    expect(await tour()).toBeUndefined();
  });

  it("makes no change you accept once its shot changed while the card waited", async () => {
    await start([shorter(3)], "shorter", { find: false, line });
    await refusedAfter(() => changeLook(held, (look) => ({ ...look, tours: [{ id: FIRST_TOUR, shots: [shot("whole", 0, 6), shot("stopper", 8, 9)] }] })));
    expect(await tour()).toEqual([["whole", 6], ["stopper", 9]]);
  });

  it("changes your own tour, not the one the page sent, gives a run going on the line after your edit, and Undo refuses when you changed the shot since", async () => {
    await saveSettings({ askBeforeChange: false });
    await changeLook(held, (look) => ({ ...look, tours: [{ id: FIRST_TOUR, look: "caption", shots: [shot("whole", 0, 6), shot("mine", 8, 5)] }] }));
    const ready = { call: "ask_engineer", args: { question: "Ready?", options: ["Yes", "No"] } };
    const { id } = await start([ready, shorter(3, "mine"), ready], "shorter", { find: false, line });
    const events = await follow(async (event, run) => {
      if (event.type !== "question") return;
      if (event.id !== "q1") {
        // Asked again after its own change: that one stands in the line too.
        expect(await runLine()).toMatchObject({ shots: [{ id: "whole" }, { id: "mine", ends: 11 }] });
        return runs.answer(infeed(), run, event.id, "Yes");
      }
      expect(await runLine()).toMatchObject({ made: false, shots: [{ id: "whole" }, { id: "mine", ends: 13 }] });
      await changeLook(held, (look) => ({ ...look, tours: [{ ...look.tours![0]!, shots: [shot("whole", 0, 6), shot("mine", 8, 7)] }] }));
      await runs.workChanged(infeed());
      expect(await runLine()).toMatchObject({ shots: [{ id: "whole" }, { id: "mine", ends: 15 }] });
      runs.answer(infeed(), run, event.id, "Yes");
    });
    await settled();
    expect(events.find((event) => event.type === "change-end")).not.toHaveProperty("made");
    expect(await tour()).toEqual([["whole", 6], ["mine", 3]]);
    // What else the tour holds stays.
    expect((await readLook(root, "infeed")).tours).toMatchObject([{ look: "caption" }]);

    await changeLook(held, (look) => ({ ...look, tours: [{ id: FIRST_TOUR, shots: [shot("whole", 0, 6), shot("mine", 8, 4)] }] }));
    await expect(runs.undo(held, workspace, id)).rejects.toThrow("Not undone: mine changed after Kinora's change");
    expect(await tour()).toEqual([["whole", 6], ["mine", 4]]);
  });

  it("takes the camera of a shot that follows a thing along when Kinora has it start with another step", async () => {
    await saveSettings({ askBeforeChange: false });
    // The stopper starts down, and is 25 mm up when its way back starts.
    await changeMotion(held, [{ change: "add", step: { id: "back", do: "move", group: "stop1", to: 0, start: { after: "s1" }, time: 5, by: "you", profile: "air" } }]);
    const revision = (await currentRevision(root, "infeed"))!;
    const { sha256 } = (await readRevision(root, "infeed", revision))!;
    const rod = { name: "Rod", volume: 1, area: 1, moments: [1, 1, 1], box: [[-8, 0, -8], [8, 80, 8]], triangles: 12, colour: null, fastener: null } satisfies PartsFile["shapes"][string];
    const placed = { path: PROPOSAL.groups[0]!.parts[0]!, shape: "rod", transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 50, 0, 1], box: [[-8, 50, -8], [8, 130, 8]], center: [0, 90, 0] } satisfies PartsFile["parts"][number];
    await publishCache(held, revision, "parts", { format: 1, sha256, recipe: CACHE_RECIPE, units: "mm", shapes: { rod }, parts: [placed], skipped: [] });
    const view = (y: number) => ({ start: { position: [900, y, 0], target: [0, y, 0] }, end: { position: [600, y, 0], target: [0, y, 0] }, follow: "stop1" }) as TourShot["camera"];
    await changeLook(held, (look) => ({ ...look, tours: [{ id: FIRST_TOUR, shots: [shot("whole", 0, 6), { ...shot("mine", 8, 5), camera: view(0) }] }] }));
    await start([{ call: "change_shots", args: { changes: [{ shot: "mine", step: "back", why: "It shows the way back." }] } }], "the way back", { find: false });
    await follow();
    await settled();
    expect((await readLook(root, "infeed")).tours?.[0]?.shots?.[1]).toMatchObject({ id: "mine", step: "back", camera: view(25) });
  });

  it("Undo all takes back changes to the motion and to the tour together, or neither", async () => {
    await saveSettings({ askBeforeChange: false });
    const slower = { call: "change_steps", args: { changes: [{ step: "s1", time: 25, why: "It is slow." }] } };
    const { id } = await start([slower, shorter(3)], "slower", { find: false, line });
    await follow();
    await settled();
    const timeOf = async () => (await readMotion(root, "infeed"))?.steps[0]?.time;
    expect([await timeOf(), await tour()]).toEqual([25, [["whole", 6], ["stopper", 3]]]);

    const saved = await readLook(root, "infeed");
    await changeLook(held, (look) => ({ ...look, tours: [{ id: FIRST_TOUR, shots: [shot("whole", 0, 6), shot("stopper", 8, 9)] }] }));
    await expect(runs.undo(held, workspace, id)).rejects.toThrow(UndoClashError);
    expect(await timeOf()).toBe(25);

    await changeLook(held, () => saved);
    await runs.undo(held, workspace, id);
    expect([await timeOf(), await tour()]).toEqual([20, undefined]);
  });

  it("Undo takes back a shot nobody touched, also once the cycle got shorter than where it stands", async () => {
    await saveSettings({ askBeforeChange: false });
    const { id } = await start([shorter(3)], "shorter", { find: false, line });
    await follow();
    await settled();
    const motion = await readMotion(root, "infeed");
    await changeMotion(held, [{ change: "step", step: { ...motion!.steps[0]!, time: 7, by: "you" } }]);
    await runs.undo(held, workspace, id);
    expect(await tour()).toBeUndefined();
  });

  it("Undo leaves the tour as it is when the motion can't go back", async () => {
    await saveSettings({ askBeforeChange: false });
    const quick = { call: "change_steps", args: { changes: [{ step: "s1", time: 5, why: "It is slow." }] } };
    const { id } = await start([shorter(3), quick], "shorter", { find: false, line });
    await follow();
    await settled();
    // A step in the time that got free: with the first one as long as before, both would move the stopper at once.
    const motion = await readMotion(root, "infeed");
    await changeMotion(held, [{ change: "add", step: { ...motion!.steps[0]!, id: "s2", start: { first: true, wait: 8 }, by: "you" } }]);
    await expect(runs.undo(held, workspace, id)).rejects.toThrow("at the same time");
    expect(await tour()).toEqual([["whole", 6], ["stopper", 3]]);
  });

  it("never writes down an automatic tour whose steps are gone: the page makes it anew", async () => {
    await saveSettings({ askBeforeChange: false });
    const old: SentLine = { ...line, shots: [shot("whole", 0, 6), { ...shot("stopper", 0, 5), step: "gone" }] };
    await start([shorter(3)], "shorter", { find: false, line: old });
    const events = await follow();
    await settled();
    expect(events.some((event) => event.type === "change")).toBe(false);
    expect(await tour()).toBeUndefined();
    // On a tour of the engineer's own that shot stays, and is of no step from then on.
    await changeLook(held, (look) => ({ ...look, tours: [{ id: FIRST_TOUR, shots: old.shots }] }));
    await start([shorter(3)], "shorter", { find: false });
    await follow();
    await settled();
    expect(await tour()).toEqual([["whole", 6], ["stopper", 3]]);
  });

  it("tells Kinora there is no line to change when the page sent none", async () => {
    const { id } = await start([shorter(3)], "shorter", { find: false });
    const events = await follow();
    await settled();
    expect(events.find((event) => event.type === "tool-end")).toMatchObject({ failed: true });
    await expect(runs.undo(held, workspace, id)).rejects.toThrow("no change of Kinora's left to undo");
  });
});

describe("Kinora's changes with several showcase tours", () => {
  const shot = (id: string, seconds: number): TourShot => ({ id, title: id, from: [1, 0, 0], move: "hold", at: 0, seconds });
  /** Two tours whose shots have the same id, as those of two copies do. */
  const [main, film]: Tour[] = [{ id: "main", name: "Showcase", shots: [shot("whole", 6)] }, { id: "film", name: "Film B", look: "caption", shots: [shot("whole", 9)] }];
  /** The page's message with the tour `tour` open. */
  const from = ({ id, name, shots }: Tour): { find: false; line: SentLine } => ({ find: false, line: { tour: { id, name: name! }, shots: shots!, shown: {} } });
  const takes = (seconds: number) => ({ call: "change_shots", args: { changes: [{ shot: "whole", seconds, why: "Shorter." }] } });
  const lasting = (tour: Tour, seconds: number): Tour => ({ ...tour, shots: [shot("whole", seconds)] });
  const tours = async () => (await readLook(root, "infeed")).tours;
  const save = (next: Tour[]) => changeLook(held, (look) => ({ ...look, tours: next }));

  beforeEach(async () => {
    await filmedMotion();
    await save([main!, film!]);
    await saveSettings({ askBeforeChange: false });
  });

  it("go into the tour your message was sent from, and back out of that one, also once it is the main one", async () => {
    const { id } = await start([takes(3)], "shorter", from(film!));
    const events = await follow();
    await settled();
    expect(events.find((event) => event.type === "change-end")).toMatchObject({ result: "applied", tourId: "film" });
    expect(await tours()).toEqual([main, lasting(film!, 3)]);
    await save([lasting(film!, 3), main!]);
    await runs.undo(held, workspace, id);
    expect(await tours()).toEqual([film, main]);
  });

  it("go into no other tour once you deleted theirs while the card waited", async () => {
    await saveSettings({ askBeforeChange: true });
    await start([takes(3)], "shorter", from(film!));
    await refusedAfter(() => save([main!]), "deleted this tour");
    expect(await tours()).toEqual([main]);
  });

  it("all go back in both tours with Undo all, or none does while one of the two is deleted", async () => {
    const { id } = await start([takes(3)], "shorter", from(main!));
    await follow();
    await settled();
    await start([takes(4)], "this one too", { ...from(film!), chat: id });
    await follow();
    await settled();
    const changed = [lasting(main!, 3), lasting(film!, 4)];
    expect(await tours()).toEqual(changed);

    await save([changed[0]!]);
    await expect(runs.undo(held, workspace, id)).rejects.toThrow(TourGoneError);
    expect(await tours()).toEqual([changed[0]]);
    await save(changed);
    await runs.undo(held, workspace, id);
    expect(await tours()).toEqual([main, film]);
  });

  it("go back in the first tour a module had when the chat is from before there were several", async () => {
    const first = { ...film!, id: FIRST_TOUR };
    await save([main!, first]);
    const { id } = await start([takes(3)], "shorter", from(first));
    await follow();
    await settled();
    await vi.waitFor(async () => expect((await readChat(workspace, "infeed", id)).events.at(-1)).toMatchObject({ type: "end" }), { timeout: 10_000 });
    const file = path.join(scratch, "home", "chats", workspace, "infeed", `${id}.jsonl`);
    const old = (await readFile(file, "utf8")).replaceAll(`,"tourId":"${FIRST_TOUR}"`, "");
    expect(old).not.toContain("tourId");
    await writeFile(file, old);
    // The helper reads the chat anew once it starts again.
    runs = helper();
    await runs.openChat(infeed(), id);
    await runs.undo(held, workspace, id);
    expect(await tours()).toEqual([main, first]);
  });
});

describe("AI runs and the builder lock", () => {
  /** You build the Infeed in a window, through the registry of locks as the app does. */
  async function buildInAWindow() {
    const builders = createBuilders({ you: held.lock.builder, runs, jobs: { busy: () => false, start: async () => {}, cancel: async () => {}, cancelModule: async () => {}, forgetModule: async () => {} } });
    await releaseLock(held);
    const window = crypto.randomUUID();
    await builders.act(infeed(), window, "take");
    return { builders, window };
  }

  it("lets only the window that builds start or stop a run, and Stop building stops it", async () => {
    const { builders, window } = await buildInAWindow();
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

  it("deletes your chats about a module with it, also one Kinora still works in, so a new module of its name starts with none", async () => {
    await start([{ say: "Found a lifter." }], "the old machine");
    await follow();
    await settled();
    const { builders, window } = await buildInAWindow();
    await willPlay([{ say: "Looking" }, { hang: true }]);
    await builders.asBuilder(infeed(), window, (lock) => runs.start(lock, "its second chat"));
    expect(await listChats(workspace, "infeed")).toHaveLength(2);

    await builders.deleteModule(infeed(), workspace);
    expect(await listChats(workspace, "infeed")).toEqual([]);
    expect(await readdir(chatsFolder())).toEqual([]);
    await addModule(root, "Infeed");
    expect(await runs.news(infeed())).toEqual({ run: null, events: [], next: 0, waiting: [] });
  });
});
