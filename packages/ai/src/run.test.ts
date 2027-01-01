import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type { RunEvent } from "@kinemate/schema";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Ending, Run, RunSettings } from "./adapter.ts";
import { type Attempt, type AttemptInput, startRunWith, type Talk } from "./run.ts";
import { TWO_PART_PROPOSAL, writeRunFolder } from "./testing/index.ts";
import { scratchFolder } from "./testing/scratch.ts";

const runFolder = async () => writeRunFolder(await scratchFolder());

const CAPABILITIES = { permissionPrompts: true, planLimit: false, resume: true, webSearch: false, exactCost: false, paysPerRun: false, messages: "next-answer" as const };

/** A stand-in adapter: each start does what `starts` says, in order. */
function talkOf(starts: ((input: AttemptInput) => Partial<Attempt> & { ending: Promise<Ending> })[]): Talk {
  let next = 0;
  return {
    capabilities: CAPABILITIES,
    workFolder: "work",
    start(input) {
      const start = starts[next++];
      if (!start) throw new Error("No more starts.");
      const made = start(input);
      return { pid: () => undefined, stop: async () => {}, cost: () => ({ tokens: { in: 0, out: 0, cacheRead: 0, cacheWrite: 0 }, usd: 0, usdExact: false }), models: () => new Map(), ...made };
    },
  };
}

function settingsFor(folder: string, more: Partial<RunSettings> = {}) {
  const events: RunEvent[] = [];
  const settings: RunSettings = { python: "python", folder, message: "What moves?", model: "a-model", quietLimitMs: 60_000, onEvent: (event) => events.push(event), ...more };
  return { settings, events };
}

const realNow = performance.now.bind(performance);
let skipped = 0;
/** Moves the clock the run reads on by `seconds`, so no test waits for a limit or has to be faster than one. */
function skipTime(seconds: number) {
  skipped += seconds * 1000;
  vi.spyOn(performance, "now").mockImplementation(() => realNow() + skipped);
}

afterEach(() => {
  skipped = 0;
  vi.restoreAllMocks();
});

describe("the shared run", () => {
  it("fails the start itself when the program can't start, and leaves no heartbeat behind", async () => {
    const folder = await runFolder();
    const { settings, events } = settingsFor(folder);
    const talk = talkOf([
      () => {
        throw new Error("No API key is saved.");
      },
    ]);
    await expect(startRunWith(talk, settings)).rejects.toThrow("No API key is saved.");
    expect(await readdir(folder)).not.toContain("beat");
    expect(events).toEqual([]);
  });

  it("refuses a spending limit when the AI says no price and Kinemate has none for the model, and starts nothing", async () => {
    const folder = await runFolder();
    const { settings } = settingsFor(folder, { spendingLimitUsd: 2 });
    await expect(startRunWith(talkOf([]), settings)).rejects.toThrow("No price is known for a-model");
    await expect(startRunWith(talkOf([]), { ...settings, model: "" })).rejects.toThrow("Choose another model, or turn the limit off");
    // A program that says its price, or a model Kinemate can estimate, starts.
    await expect(startRunWith({ ...talkOf([]), capabilities: { ...CAPABILITIES, exactCost: true } }, settings)).rejects.toThrow("No more starts.");
    await expect(startRunWith(talkOf([]), { ...settings, model: "gpt-6.2-sol" })).rejects.toThrow("No more starts.");
  });

  // $3 per million in and $15 out: 100,000 in and 20,000 out is $0.60, past a $0.50 limit.
  const PAST_LIMIT = { type: "cost" as const, tokens: { in: 100_000, out: 20_000, cacheRead: 0, cacheWrite: 0 }, usd: 0.6, usdExact: false };
  /** A run on a priced model that says only a cost past the limit, then waits forever. */
  async function pastTheLimit(more: Partial<RunSettings> = {}) {
    const { settings, events } = settingsFor(await runFolder(), { spendingLimitUsd: 0.5, model: "gemini-4-neon", ...more });
    const run = await startRunWith(talkOf([({ emit }) => (emit(PAST_LIMIT), { ending: new Promise<Ending>(() => {}) })]), settings);
    return { end: await run.ended, events };
  }

  it("ends a run at the spending limit by Kinemate's estimate", async () => {
    const { end, events } = await pastTheLimit();
    expect(end).toMatchObject({ end: "spending-limit" });
    expect(events[0]).toEqual(PAST_LIMIT);
  });

  it("ends a resumed run at the spending limit by a cost it still holds back", async () => {
    // Only a cost: the run holds it back until Kinora does something, which never comes.
    const { end, events } = await pastTheLimit({ resume: "an-old-session", fresh: "The chat so far." });
    expect(end).toMatchObject({ end: "spending-limit" });
    expect(events[0]).toEqual(PAST_LIMIT);
  });

  it("ends as a failed run when the new session it starts again with can't start", async () => {
    const folder = await runFolder();
    const { settings, events } = settingsFor(folder, { resume: "an-old-session", fresh: "The chat so far." });
    const talk = talkOf([
      () => ({ ending: Promise.resolve({ end: "failed", message: "No such session." }) }),
      () => {
        throw new Error("No API key is saved.");
      },
    ]);
    const run = await startRunWith(talk, settings);
    expect(await run.ended).toMatchObject({ type: "end", end: "failed", message: "No API key is saved." });
    expect(events.filter((event) => event.type === "end")).toHaveLength(1);
  });

  it("no longer says Kinora writes motion once it starts again with a new session", async () => {
    const said: (boolean | "starts again")[] = [];
    const { settings } = settingsFor(await runFolder(), { resume: "an-old-session", fresh: "The chat so far.", onWriting: (now) => said.push(now) });
    const run = await startRunWith(
      talkOf([
        ({ working }) => (working({ name: "submit_proposal", kind: "toolbox" }), { ending: Promise.resolve({ end: "failed", message: "The connection broke." }) }),
        () => (said.push("starts again"), { ending: Promise.resolve({ end: "done" }) }),
      ]),
      settings,
    );
    await run.ended;
    expect(said).toEqual([true, false, "starts again"]);
  });

  it("starts no new session when Stop comes while the old one ends", async () => {
    const { settings } = settingsFor(await runFolder(), { resume: "an-old-session", fresh: "The chat so far." });
    let cleaned!: () => void;
    const cleaning = new Promise<void>((resolve) => (cleaned = resolve));
    let stopping!: () => void;
    const stopAsked = new Promise<void>((resolve) => (stopping = resolve));
    let starts = 0;
    const run = await startRunWith(
      talkOf([
        () => (starts++, { ending: Promise.resolve({ end: "failed", message: "No such session." }), stop: () => (stopping(), cleaning) }),
        () => (starts++, { ending: new Promise<Ending>(() => {}) }),
      ]),
      settings,
    );
    // The old try failed, and its program is being ended: Stop now.
    await stopAsked;
    run.stop();
    cleaned();
    expect(await run.ended).toMatchObject({ end: "stopped" });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(starts).toBe(1);
  });

  it("ends as a failed run when a start's ending rejects", async () => {
    const { settings } = settingsFor(await runFolder());
    const run = await startRunWith(talkOf([() => ({ ending: Promise.reject(new Error("The pipe broke.")) })]), settings);
    expect(await run.ended).toMatchObject({ end: "failed", message: "The pipe broke." });
  });

  it("still waits for the proposal to be saved when the program can't be stopped, and says so", async () => {
    const folder = await runFolder();
    let saved!: () => void;
    const saving = new Promise<void>((resolve) => (saved = resolve));
    const order: string[] = [];
    const { settings } = settingsFor(folder, {
      onProposal: async () => {
        await saving;
        order.push("saved");
        return "p001";
      },
    });
    let input!: AttemptInput;
    const run = await startRunWith(
      talkOf([
        (given) => {
          input = given;
          return { ending: new Promise<Ending>(() => {}), stop: () => Promise.reject(new Error("Access is denied.")) };
        },
      ]),
      settings,
    );
    await writeFile(path.join(folder, "proposal.json"), JSON.stringify(TWO_PART_PROPOSAL));
    input.emit(input.tools.start("t1", { name: "submit_proposal", kind: "toolbox" }, {}));
    for (const event of input.tools.end("t1", false)) input.emit(event);
    run.stop();
    const ended = run.ended.then((end) => order.push("ended") && end);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(order).toEqual([]);
    saved();
    const end = await ended;
    expect(order).toEqual(["saved", "ended"]);
    expect(end).toMatchObject({ end: "failed", message: "Kinemate couldn't end the program: Access is denied." });
  });

  it("says when the proposal couldn't be saved, also when the turn or a Stop ended the run first", async () => {
    const ways: [string, () => Promise<Ending>, ((run: Run) => void)?][] = [
      ["the turn", () => Promise.resolve({ end: "done" })],
      ["a Stop", () => new Promise(() => {}), (run) => run.stop()],
    ];
    for (const [first, ending, then] of ways) {
      const folder = await runFolder();
      await writeFile(path.join(folder, "proposal.json"), JSON.stringify(TWO_PART_PROPOSAL));
      let fail!: (error: Error) => void;
      const { settings, events } = settingsFor(folder, { onProposal: () => new Promise((_, reject) => (fail = reject)) });
      const handsIn = ({ emit, tools }: AttemptInput) => {
        emit(tools.start("t1", { name: "submit_proposal", kind: "toolbox" }, {}));
        tools.end("t1", false).forEach(emit);
        return { ending: ending() };
      };
      const run = await startRunWith(talkOf([handsIn]), settings);
      then?.(run);
      await vi.waitFor(() => expect(fail).toBeDefined());
      // The run has ended, and only waits for the proposal.
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(events.some((event) => event.type === "end")).toBe(false);
      fail(new Error("The disk is full."));
      expect(await run.ended, first).toMatchObject({ end: "failed", message: "Kinemate couldn't save the proposal: The disk is full." });
    }
  });

  it("tells what the session cost so far as the last thing before the end, however the run ends", async () => {
    const session = { id: "a-session", total: { usd: 0.4, models: {} } };
    const never = () => new Promise<Ending>(() => {});
    const ways: [string, Partial<RunSettings>, () => Promise<Ending>, ((run: Run) => void)?][] = [
      ["done", {}, () => Promise.resolve({ end: "done" })],
      ["failed", {}, () => Promise.resolve({ end: "failed", message: "The model refused." })],
      ["time-limit", { quietLimitMs: 1 }, never],
      ["stopped", {}, never, (run) => run.stop()],
      ["app-closed", {}, never, (run) => run.stop("app-closed")],
    ];
    for (const [end, more, ending, then] of ways) {
      const { settings, events } = settingsFor(await runFolder(), more);
      const run = await startRunWith(talkOf([() => ({ ending: ending(), session: () => session })]), settings);
      then?.(run);
      expect((await run.ended).end).toBe(end);
      expect(events.slice(-2), end).toEqual([{ type: "session", ...session }, expect.objectContaining({ type: "end", end })]);
    }
  });

  /** A run that does nothing by itself, with 30 seconds to answer a question and a quiet limit of 60. `ask` asks one as the tool box does. */
  async function hangs() {
    const folder = await runFolder();
    const file = path.join(folder, "request.json");
    const request = JSON.parse(await readFile(file, "utf8")) as { questions: string };
    await writeFile(file, JSON.stringify({ ...request, answerWithin: 30 }));
    const { settings, events } = settingsFor(folder);
    const start = (then?: () => void) => startRunWith(talkOf([() => (then?.(), { ending: new Promise<Ending>(() => {}) })]), settings);
    /** Writes the question in one step: the run may look at any moment, and never sees half a file. */
    const ask = async (id: string) => {
      const question = path.join(request.questions, `${id}.question.json`);
      await mkdir(request.questions, { recursive: true });
      await writeFile(`${question}.tmp`, JSON.stringify({ format: 1, question: "How far?", options: ["25 mm", "40 mm"] }));
      await rename(`${question}.tmp`, question);
    };
    const seen = (event: Partial<RunEvent>) => vi.waitFor(() => expect(events).toContainEqual(expect.objectContaining(event)), 3000);
    const answers = () => events.filter((event) => event.type === "answer");
    // The run tells of an answer before it writes it down, so a busy computer may need a moment for the file.
    const written = (id: string) => vi.waitFor(async () => JSON.parse(await readFile(path.join(request.questions, `${id}.answer.json`), "utf8")) as unknown, 3000);
    /** Starts the run and asks q1, which nobody answers in time. */
    const closesQuestion = async () => {
      const run = await start();
      await ask("q1");
      await seen({ type: "question", id: "q1" });
      skipTime(31);
      await seen({ type: "answer", id: "q1" });
      return run;
    };
    return { start, ask, closesQuestion, events, seen, answers, written };
  }

  it("closes a question nobody answers in time, and then still stops a run that does nothing", async () => {
    const { closesQuestion, events, answers, written } = await hangs();
    const run = await closesQuestion();
    expect(await written("q1")).toEqual({ format: 1, answer: null });
    skipTime(61);
    expect(await run.ended).toMatchObject({ end: "time-limit" });
    expect(events.map((event) => event.type)).toEqual(["question", "answer", "end"]);
    expect(answers()).toEqual([{ type: "answer", id: "q1", answer: null }]);
  });

  it("still asks a question that was there before the quiet time was up", async () => {
    const { start, ask, events, seen } = await hangs();
    await ask("q1");
    // The time is up before the run's first look, as after this computer stood still.
    const run = await start(() => skipTime(61));
    await seen({ type: "question", id: "q1" });
    run.stop();
    expect(await run.ended).toMatchObject({ end: "stopped" });
    expect(events.map((event) => event.type)).toEqual(["question", "end"]);
  });

  it("says when an answer comes too late, and never shows it as given", async () => {
    const { closesQuestion, answers, written } = await hangs();
    const run = await closesQuestion();
    expect(await run.answer("q1", "40 mm")).toBe(false);
    expect(answers()).toEqual([{ type: "answer", id: "q1", answer: null }]);
    expect(await written("q1")).toEqual({ format: 1, answer: null });
    run.stop();
    await run.ended;
  });

  it("keeps an answer that comes in time, also once the time is up", async () => {
    const { start, ask, seen, answers, written } = await hangs();
    const run = await start();
    for (const id of ["q1", "q2"]) {
      await ask(id);
      await seen({ type: "question", id });
    }
    expect(await run.answer("q1", "40 mm")).toBe(true);
    skipTime(31);
    // Once q2 is closed, the run has looked at the time of q1 too.
    await seen({ type: "answer", id: "q2" });
    expect(answers()).toEqual([
      { type: "answer", id: "q1", answer: "40 mm" },
      { type: "answer", id: "q2", answer: null },
    ]);
    expect(await written("q1")).toEqual({ format: 1, answer: "40 mm" });
    run.stop();
    await run.ended;
  });

  it("still asks a question whose file can't be read at first", async () => {
    const folder = await runFolder();
    const { questions } = JSON.parse(await readFile(path.join(folder, "request.json"), "utf8")) as { questions: string };
    const { settings, events } = settingsFor(folder);
    const run = await startRunWith(talkOf([() => ({ ending: new Promise<Ending>(() => {}) })]), settings);
    // A folder can't be read as a file, as one that a virus scanner holds open on Windows.
    const file = path.join(questions, "q1.question.json");
    await mkdir(file);
    await new Promise((resolve) => setTimeout(resolve, 600));
    await rm(file, { recursive: true });
    await writeFile(file, JSON.stringify({ format: 1, question: "How far?", options: [] }));

    await vi.waitFor(() => expect(events).toEqual([{ type: "question", id: "q1", question: "How far?", options: [] }]), 3000);
    expect(await readdir(questions)).toEqual(["q1.question.json"]);
    run.stop();
    await run.ended;
  });

  it("hands the answer to its one question to the helper, and tells the tool box what it said", async () => {
    /** What the tool box reads after it hands in `reply` in a run with this `onReply`. */
    const told = async (reply: object, onReply?: RunSettings["onReply"]) => {
      const folder = await runFolder();
      const { questions } = JSON.parse(await readFile(path.join(folder, "request.json"), "utf8")) as { questions: string };
      const { settings, events } = settingsFor(folder, onReply && { onReply });
      const run = await startRunWith(talkOf([() => ({ ending: new Promise<Ending>(() => {}) })]), settings);
      await writeFile(path.join(questions, "r1.reply.json"), JSON.stringify(reply));
      const said = await vi.waitFor(async () => JSON.parse(await readFile(path.join(questions, "r1.answer.json"), "utf8")) as { answer: string }, 3000);
      run.stop();
      await run.ended;
      expect(events.map(({ type }) => type)).toEqual(["end"]);
      return said.answer;
    };
    const reply = { format: 1, answer: "100", why: "The new name says 100." };
    expect(await told(reply, async ({ answer, why }) => `${answer}: ${why}`)).toBe("100: The new name says 100.");
    expect(await told(reply)).toBe("This run has no question to answer.");
    expect(await told({ format: 1, answer: "100" }, async () => "Taken.")).toMatch(/^Kinemate couldn't read the answer/);
    expect(await told(reply, () => Promise.reject(new Error("The disk is full.")))).toBe("Kinemate couldn't take the answer: The disk is full.");
  });

  /** A run that goes on until it is stopped, with the tool box played by the test: `overview` answers, with what waits at its top. */
  async function working(more: Partial<RunSettings> = {}, messages: "next-answer" | "next-turn" = "next-answer") {
    const folder = await runFolder();
    const { questions } = JSON.parse(await readFile(path.join(folder, "request.json"), "utf8")) as { questions: string };
    const order: string[] = [];
    const { settings } = settingsFor(folder, { onRead: (id) => order.push(id), ...more });
    let input!: AttemptInput;
    const talk = talkOf([(given) => ((input = given), { ending: new Promise<Ending>(() => {}) })]);
    const run = await startRunWith({ ...talk, capabilities: { ...CAPABILITIES, messages } }, settings);
    void run.ended.then(() => order.push("end"));
    const files = () => readdir(questions).then((names) => names.filter((name) => name.endsWith(".message.json")));
    const overview = async (failed = false) => {
      input.emit(input.tools.start("t1", { name: "overview", kind: "toolbox" }, {}));
      await writeFile(path.join(questions, "m1.claim"), "", { flag: "wx" });
      await writeFile(path.join(questions, "m1.receipt.json"), JSON.stringify({ format: 1, tool: "overview", at: Date.now() }));
      for (const event of input.tools.end("t1", failed)) input.emit(event);
    };
    return { run, order, files, overview };
  }

  it("says that Kinora read a message, also one she got in the last moment before the end", async () => {
    const { run, order, overview } = await working();
    expect(await run.offer([{ id: "a", text: "Not the door." }])).toEqual([]);
    await overview();
    // Stop comes before the run's next look at the folder.
    run.stop();
    await run.ended;
    expect(order).toEqual(["a", "end"]);
  });

  it("doesn't call a message read when the tool's answer never reached the AI, or the run ended first", async () => {
    const lost = await working();
    await lost.run.offer([{ id: "a", text: "Not the door." }]);
    await lost.overview(true);
    expect(await lost.run.offer([])).toEqual(["a"]);
    const unread = await working();
    await unread.run.offer([{ id: "a", text: "Not the door." }]);
    for (const { run, order } of [lost, unread]) {
      run.stop();
      await run.ended;
      expect(order).toEqual(["end"]);
      expect(await run.offer([{ id: "b", text: "Too late." }])).toEqual([]);
    }
    expect(await unread.files()).toEqual(["m1.message.json"]);
  });

  it("puts nothing in front of a program that takes messages only after the turn", async () => {
    const { run, files } = await working({}, "next-turn");
    expect(run.messages).toBe("next-turn");
    expect(await run.offer([{ id: "a", text: "Not the door." }])).toEqual([]);
    expect(await files()).toEqual([]);
    run.stop();
    await run.ended;
  });

  it("asks before the web only, when that is what the run asks for", async () => {
    let permit!: AttemptInput["permit"];
    const { settings, events } = settingsFor(await runFolder(), { ask: "web" });
    const run = await startRunWith(talkOf([(input) => ((permit = input.permit), { ending: new Promise<Ending>(() => {}) })]), settings);
    expect(await permit("t1", { name: "overview", kind: "toolbox" }, {})).toBe(true);
    const web = permit("t2", { name: "WebSearch", kind: "web" }, { query: "DFM-32-100" });
    expect(events).toMatchObject([{ type: "permission", id: "t2" }]);
    run.permit("t2", false);
    expect(await web).toBe(false);
    run.stop();
    await run.ended;
  });

  it("keeps the end it was given when the program stops", async () => {
    const { settings } = settingsFor(await runFolder());
    const run = await startRunWith(talkOf([() => ({ ending: new Promise<Ending>(() => {}) })]), settings);
    run.stop();
    expect(await run.ended).toMatchObject({ end: "stopped" });
  });
});
