import { mkdir, mkdtemp, readdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { RunEvent } from "@kinemate/schema";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { olderThan } from "../acp/find-program.ts";
import type { Adapter, EndEvent, Run, RunSettings } from "../adapter.ts";
import { type FakeProgram, writeFakeProgram, writeRunFolder } from "./index.ts";

/**
 * The cases every adapter must pass. For each, the driver makes its fake program do one thing:
 * - "one turn": say `CONTRACT_WORDS.said`, and end the turn.
 * - "two turns": the same in each turn. The second goes on from the first one's session.
 * - "stop": say something, then keep working until it is stopped.
 * - "question": ask the tool box's `ask_engineer` with `CONTRACT_WORDS.question`, then end.
 * - "permission": ask to use a tool that isn't the tool box's or the web's, then end.
 * - "failed": end the turn with an error, in the words `CONTRACT_WORDS.failed`.
 * - "usage limit": end the turn at the plan's usage limit.
 * - "crash": say something, then exit with an error in the middle of the turn.
 * - "hang at start": start, and never answer anything.
 */
export const CONTRACT_CASES = ["one turn", "two turns", "stop", "question", "permission", "failed", "usage limit", "crash", "hang at start"] as const;
export type ContractCase = (typeof CONTRACT_CASES)[number];

/** The words the fake programs use, so the suite can find them in the events. */
export const CONTRACT_WORDS = {
  said: "A stopper rises 25 mm.",
  question: { question: "Which way does it move?", options: ["Up", "Down"] },
  failed: "The model refused the request.",
};

/** A run folder and the chat's own folder, which every turn of a chat shares. */
export type ContractPlace = { folder: string; chat: string };

/**
 * What one adapter brings to the contract. `prepare` readies its fake program for one case and one
 * turn (1 or 2), and gives the connection the run starts with.
 */
export type ContractDriver<C> = {
  adapter: Adapter<C>;
  /** The Python that runs the tool box. */
  python: string;
  prepare(scenario: ContractCase, place: ContractPlace, turn: number): Promise<C>;
  /** Cases this adapter can't support, each with the reason. They show as skipped. */
  optOut?: Partial<Record<ContractCase, string>>;
};

/** How long a case may take, start to end. A hang must end well before. */
const CASE_MS = 30_000;
/** The time limit of the run that never hears from its program. */
const HANG_LIMIT_MS = 2000;

/** True once process `pid` is gone. */
function gone(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return false;
  } catch {
    return true;
  }
}

/**
 * Registers the contract for one adapter, as a Vitest `describe`: every case in `CONTRACT_CASES`,
 * started through `adapter.startRun` on the two-part machine, with the real tool box.
 */
export function adapterContract<C>(name: string, driver: ContractDriver<C>): void {
  describe(`the ${name} adapter's contract`, () => {
    const scratch: string[] = [];
    afterAll(() => Promise.all(scratch.map((folder) => rm(folder, { recursive: true, force: true }))));

    const newPlace = async (): Promise<ContractPlace> => {
      const root = await mkdtemp(path.join(os.tmpdir(), "km-contract-"));
      scratch.push(root);
      const chat = path.join(root, "chat");
      await mkdir(chat, { recursive: true });
      return { folder: root, chat };
    };

    /** Starts one turn. `onEvent` sees each event with the run, once it started. */
    async function turn(scenario: ContractCase, place: ContractPlace, number: number, more: Partial<RunSettings> = {}, onEvent?: (event: RunEvent, run: Run) => void) {
      const folder = await writeRunFolder(await mkdtemp(path.join(place.folder, "run-")));
      const connection = await driver.prepare(scenario, { ...place, folder }, number);
      const events: RunEvent[] = [];
      let started: Run | undefined;
      const pending: RunEvent[] = [];
      started = await driver.adapter.startRun(
        {
          python: driver.python,
          folder,
          work: place.chat,
          message: "What moves here?",
          model: "opus",
          timeLimitMs: 60_000,
          ...more,
          onEvent: (event) => {
            events.push(event);
            if (started) onEvent?.(event, started);
            else pending.push(event);
          },
        },
        connection,
      );
      for (const event of pending.splice(0)) onEvent?.(event, started);
      const run = started;
      let pid: number | undefined;
      const watch = setInterval(() => (pid ??= run.pid()), 20);
      const end = await run.ended;
      clearInterval(watch);
      pid ??= run.pid();
      return { run, events, end, pid };
    }

    /** Expects the program and what it started to be gone soon after the end. */
    async function goneAfter(pid: number | undefined) {
      if (pid !== undefined) await expect.poll(() => gone(pid), { timeout: 5000 }).toBe(true);
    }

    const texts = (events: RunEvent[]) => events.flatMap((event) => (event.type === "text" ? [event.text] : []));
    const ends = (events: RunEvent[]) => events.filter((event): event is EndEvent => event.type === "end");

    const CASES: Record<ContractCase, () => Promise<void>> = {
      async "one turn"() {
        const { events, end, pid } = await turn("one turn", await newPlace(), 1);
        expect(end.end).toBe("done");
        expect(texts(events)).toContain(CONTRACT_WORDS.said);
        expect(ends(events)).toEqual([end]);
        expect(events.at(-1)).toEqual(end);
        expect(end.usdExact).toBe(driver.adapter.capabilities.exactCost);
        if (driver.adapter.capabilities.resume) expect(events.some((event) => event.type === "session")).toBe(true);
        await goneAfter(pid);
      },

      async "two turns"() {
        const place = await newPlace();
        const first = await turn("two turns", place, 1);
        expect(first.end.end).toBe("done");
        const sessions = first.events.filter((event) => event.type === "session");
        const session = sessions.at(-1);
        expect(session?.type).toBe("session");
        if (session?.type !== "session") return;
        const second = await turn("two turns", place, 2, { resume: session.id, ...(session.total && { before: session.total }), fresh: "The chat so far: …", message: "And how far?" });
        expect(second.end.end).toBe("done");
        expect(texts(second.events)).toContain(CONTRACT_WORDS.said);
        // The session went on: no other session is told.
        expect(second.events.filter((event) => event.type === "session").every((event) => event.type === "session" && event.id === session.id)).toBe(true);
        await goneAfter(second.pid);
      },

      async stop() {
        const { events, end, pid } = await turn("stop", await newPlace(), 1, {}, (event, run) => event.type === "text" && run.stop());
        expect(end.end).toBe("stopped");
        expect(texts(events).length).toBeGreaterThan(0);
        await goneAfter(pid);
      },

      async question() {
        const { events, end } = await turn("question", await newPlace(), 1, {}, (event, run) => event.type === "question" && void run.answer(event.id, "Up"));
        expect(end.end).toBe("done");
        expect(events).toContainEqual(expect.objectContaining({ type: "question", ...CONTRACT_WORDS.question }));
        expect(events).toContainEqual(expect.objectContaining({ type: "answer", answer: "Up" }));
        const used = events.filter((event) => event.type === "tool-end");
        expect(used.length).toBeGreaterThan(0);
        expect(used.every((event) => event.type === "tool-end" && !event.failed)).toBe(true);
      },

      async permission() {
        const { events, end } = await turn("permission", await newPlace(), 1, {}, (event, run) => event.type === "permission" && run.permit(event.id, true));
        expect(end.end).toBe("done");
        const asked = events.find((event) => event.type === "permission");
        expect(asked).toMatchObject({ type: "permission", words: expect.any(String) });
        expect(events).toContainEqual({ type: "permitted", id: asked?.type === "permission" ? asked.id : "", allow: true });
      },

      async failed() {
        const { end, pid } = await turn("failed", await newPlace(), 1);
        expect(end.end).toBe("failed");
        expect(end.message).toContain(CONTRACT_WORDS.failed);
        await goneAfter(pid);
      },

      async "usage limit"() {
        const { end } = await turn("usage limit", await newPlace(), 1);
        expect(end.end).toBe("plan-limit");
      },

      async crash() {
        const { end, pid } = await turn("crash", await newPlace(), 1);
        expect(end.end).toBe("failed");
        expect(end.message).toBeTruthy();
        await goneAfter(pid);
      },

      async "hang at start"() {
        const { end, pid } = await turn("hang at start", await newPlace(), 1, { timeLimitMs: HANG_LIMIT_MS });
        expect(end.end).toBe("time-limit");
        await goneAfter(pid);
      },
    };

    for (const scenario of CONTRACT_CASES) {
      const reason = driver.optOut?.[scenario];
      if (reason) it.skip(`${scenario} (opted out: ${reason})`, () => {});
      else it(scenario, CASES[scenario], CASE_MS);
    }
  });
}

/**
 * Registers the test that a Stop before the program started keeps it from starting at all. `start`
 * starts a run on the run folder `folder` with the fake program `fake`, which never answers.
 */
export function stopsBeforeStart(name: string, start: (folder: string, fake: FakeProgram) => Promise<Run>): void {
  it(`never starts ${name} when Stop comes before it started`, async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "km-early-stop-"));
    try {
      const folder = path.join(root, "run");
      await mkdir(folder, { recursive: true });
      await writeRunFolder(folder);
      const fake = await writeFakeProgram(root, "program", [{ hang: true }]);
      const run = await start(folder, fake);
      run.stop();
      expect((await run.ended).end).toBe("stopped");
      // Long enough for a program started anyway to write down its start.
      await new Promise((resolve) => setTimeout(resolve, 500));
      expect(await fake.calls()).toEqual([]);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
}

/**
 * The contract's transcripts in `folder`, one for each program and case, such as
 * antigravity-1.5.25-stop.ndjson. Gives the file of one, of the newest version there is.
 */
export async function contractTranscripts(folder: string): Promise<(program: string, scenario: string) => string> {
  const files = await readdir(folder);
  return (program, scenario) => {
    const ending = `-${scenario.replace(/ /g, "-")}.ndjson`;
    const versionOf = (file: string) => file.slice(program.length + 1, -ending.length);
    // The newest version's, so a recording made again on a newer program counts even while the old one is still there.
    const found = files
      .filter((file) => file.startsWith(`${program}-`) && file.endsWith(ending) && /^\d+(\.\d+)*$/.test(versionOf(file)))
      .sort((a, b) => (olderThan(versionOf(a), versionOf(b)) ? 1 : olderThan(versionOf(b), versionOf(a)) ? -1 : 0))[0];
    if (!found) throw new Error(`No contract transcript for ${program}: ${scenario}.`);
    return path.join(folder, found);
  };
}

/**
 * A list for the fakes a driver writes. After each test, every frame Kinemate sent must have fit
 * their transcripts. Checked while the fake's folder is still there: the contract deletes its
 * folders when its cases end, and a missing note reads as no mismatch.
 */
export function checkedFakes(): FakeProgram[] {
  const fakes: FakeProgram[] = [];
  afterEach(async () => {
    for (const fake of fakes.splice(0)) expect(await fake.mismatch()).toBeNull();
  });
  return fakes;
}
