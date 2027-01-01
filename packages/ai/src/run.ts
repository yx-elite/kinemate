import { randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { NO_COST, Proposal, type RunCost, type RunEnd, type RunEvent, type SessionTotal, type Tokens, ToolboxChange, ToolboxQuestion, ToolboxReply, ToolboxRequest } from "@kinemate/schema";
import { type Said, say, sentences, t, told } from "@kinemate/words";
import type { Capabilities, EndEvent, Ending, Run, RunSettings } from "./adapter.ts";
import { approvedQuestion } from "./approved-ask.ts";
import { MessageBox } from "./messages.ts";
import { priceOf } from "./prices.ts";
import { errorInEnglish, errorText } from "./problems.ts";
import { handsInMotion, runsWithoutAsking, type Tool, ToolUses, toolWords } from "./tools.ts";

/** What one start of the program gets from the shared run. */
export type AttemptInput = {
  /** The first message of this start. */
  prompt: string;
  /** The session it goes on from, and what that session cost so far. Left out for a new session. */
  resume?: string;
  before?: SessionTotal;
  settings: RunSettings;
  /** The folder the program works in. It already exists. */
  work: string;
  /** The tool box's request.json, as read from the run folder. */
  request: ToolboxRequest;
  /** The tool uses of this start: the reader tells it each one, and sends on the events it gives. */
  tools: ToolUses;
  /** Hands on one run event. */
  emit(event: RunEvent): void;
  /**
   * Tells the run Kinora is at work with nothing to show yet, such as a piece of a message or its thinking, so it
   * isn't quiet. `writes` is the tool whose input it is writing, when the program says so.
   */
  working(writes?: Tool): void;
  /**
   * Asks the engineer if `tool` may run, and waits for the answer. A tool box or web tool runs at
   * once unless they chose Ask first. `id` is the program's own id for the request, if it has one.
   */
  permit(id: string | undefined, tool: Tool, input: Record<string, unknown>): Promise<boolean>;
  /** Aborts the moment the run ends. */
  signal: AbortSignal;
};

/** One start of the program, made by an adapter, until it said how the turn ended. */
export type Attempt = {
  ending: Promise<Ending>;
  /** The program's process number, once it runs. */
  pid(): number | undefined;
  /** Ends the program and every program it started, such as the tool box. */
  stop(): Promise<void>;
  /** What this start cost so far. */
  cost(): RunCost;
  /** The tokens so far, by model. */
  models(): Map<string, Tokens>;
  /**
   * The chat's session and what it cost so far, this start included, once the program said so. The run
   * tells it last, however it ends: the next turn needs it as its `before`. Left out when the program
   * keeps no session.
   */
  session?(): { id: string; total: SessionTotal } | undefined;
};

/** What an adapter brings to the shared run: what it can do, and how to start its program once. */
export type Talk = {
  capabilities: Capabilities;
  /**
   * The program says its own estimate of the cost while it runs, and stops at the limit itself, as
   * Claude Code does through a gateway. Kinemate then needs no price of its own for the model.
   */
  ownEstimate?: boolean;
  /** The name of the empty folder inside the run folder the program works in, when `work` is left out. */
  workFolder: string;
  start(input: AttemptInput): Attempt;
};

/** Why a run with the spending limit on can't start on a model with no price. */
const noPrice = (model: string) => (model ? say("ai.run.noPrice", { model }) : say("ai.run.noPriceForDefault"));
export const noPriceWords = (model: string) => told(noPrice(model));

/**
 * A run that can't start for a reason you can put right, in words written for you. Any other error of a
 * start is a fault, and its words may name files on this computer.
 */
export class CantStartError extends Error {
  readonly said: Said;

  constructor(said: Said) {
    super(told(said));
    this.name = "CantStartError";
    this.said = said;
  }
}

/** Events that say nothing of what Kinora did, so a resumed session that fails after them can still start again unseen. */
const QUIET: ReadonlySet<RunEvent["type"]> = new Set(["cost", "limit", "session"]);

const LOOK_EVERY_MS = 250;
const BEAT_EVERY_MS = 1000;

/**
 * Starts a run, with the program `talk` starts, and Kinemate's tool box and the web as its only
 * tools. This part is the same for every provider: the tool box and this runner talk through the run
 * folder (questions, changes and answers, and the heartbeat that tells the tool box the app is still
 * here), the clock that stands still while the engineer answers, the hand-in of proposals, and the
 * events of a resumed session held back until Kinora does something. With `resume`, it goes on from
 * the chat's session, and starts a new one from `fresh` when that can't be done. See docs/ai-runs.md.
 */
export async function startRunWith(talk: Talk, settings: RunSettings): Promise<Run> {
  // A program that says no price, such as Codex with an API key, is held to the limit by Kinemate's
  // own estimate from the tokens (`prices.ts`). A model with no price there can't be: a limit nothing
  // holds would only look safe. A program with its own estimate holds it by that.
  if (settings.spendingLimitUsd !== undefined && !talk.capabilities.exactCost && !talk.ownEstimate && !priceOf(settings.model)) {
    throw new CantStartError(noPrice(settings.model));
  }
  const request = ToolboxRequest.parse(JSON.parse(await readFile(path.join(settings.folder, "request.json"), "utf8")));
  const work = settings.work ?? path.join(settings.folder, talk.workFolder);
  await mkdir(work, { recursive: true });
  await mkdir(request.questions, { recursive: true });

  const abort = new AbortController();
  const started = performance.now();
  const asked = new Set<string>();
  const permits = new Map<string, (allow: boolean) => void>();
  let ended = false;
  let tools = new ToolUses();
  let attempt: Attempt | undefined;

  /** Questions and permissions the engineer hasn't answered. The quiet clock stands still while there are any. */
  const waiting = new Set<string>();
  /** When Kinora last did something, or the engineer last answered. A busy run never stops for time, only one that went quiet. */
  let heard = performance.now();
  /** Whether the input of a tool that hands in motion is on its way: the longest thing Kinora writes. */
  let writing = false;
  const working = (writes?: Tool) => {
    heard = performance.now();
    const now = writes !== undefined && handsInMotion(writes);
    if (now === writing || ended) return;
    writing = now;
    settings.onWriting?.(now);
  };
  const wait = (id: string) => waiting.add(id);
  const answered = (id: string) => {
    if (!waiting.delete(id)) return false;
    if (waiting.size === 0) heard = performance.now();
    return true;
  };
  const quiet = () => (waiting.size > 0 ? 0 : performance.now() - heard);

  /** What the engineer writes meanwhile, on its way to Kinora. */
  const messages = new MessageBox(request.questions, (id) => settings.onRead?.(id));

  /** The proposal being saved, if one was handed in. The end waits for it. */
  let handingIn = Promise.resolve();
  /** The proposal file as last saved: a step tool that changed the saved motion instead writes none, so the old one is never saved twice. */
  let handedIn: string | undefined;
  /** Why it couldn't be saved. The end tells it, also when the turn was over before the save failed. */
  let notSaved: string | undefined;
  const handIn = async () => {
    try {
      const text = await readFile(request.proposal, "utf8").catch(() => undefined);
      if (text === undefined || text === handedIn) return;
      handedIn = text;
      const proposal = Proposal.parse(JSON.parse(text));
      const id = await settings.onProposal?.(proposal);
      if (id) settings.onEvent({ type: "proposal", proposal: id });
    } catch (error) {
      notSaved = t("ai.run.proposalNotSaved", { why: errorText(error) });
      finish("failed");
    }
  };

  /**
   * Events of a resumed session, held back until Kinora does something: when the session can't go
   * on, the run starts again from `fresh`, and the engineer never sees the try that failed.
   */
  let held: RunEvent[] | undefined = settings.resume ? [] : undefined;
  const emit = (event: RunEvent) => {
    if (ended) return;
    working();
    if (event.type === "limit" && !talk.capabilities.planLimit) return;
    const overLimit = event.type === "cost" && !event.usdExact && settings.spendingLimitUsd !== undefined && event.usd > settings.spendingLimitUsd;
    if (held && QUIET.has(event.type)) {
      held.push(event);
      // A held cost past the limit ends the run too: the end sends what was held first.
      if (overLimit) finish("spending-limit");
      return;
    }
    if (held) {
      const waited = held;
      held = undefined;
      for (const early of waited) emit(early);
    }
    settings.onEvent(event);
    if (overLimit) finish("spending-limit");
    if (event.type !== "tool-end" || event.failed) return;
    if (tools.handsIn(event.id)) handingIn = handingIn.then(handIn);
    const tool = tools.toolboxTool(event.id);
    if (tool) messages.ended(tool);
  };

  let resolveEnded: (event: EndEvent) => void = () => {};
  const endedPromise = new Promise<EndEvent>((resolve) => (resolveEnded = resolve));
  function finish(end: RunEnd, message?: string, log?: string[]) {
    if (ended) return;
    // A run that said nothing still tells its cost and its session.
    for (const event of held ?? []) settings.onEvent(event);
    held = undefined;
    for (const event of tools.closeOpen()) settings.onEvent(event);
    working();
    ended = true;
    clearInterval(beat);
    clearInterval(look);
    abort.abort();
    for (const deny of permits.values()) deny(false);
    // Waits for both, even when the program couldn't be stopped: the proposal is still saved first.
    const stopping = (async () => attempt?.stop())();
    void Promise.allSettled([stopping, handingIn]).then(async ([stopped]) => {
      // The tool box is gone now, so nothing more goes out: what the AI got in its last moment still counts as read.
      await messages.look();
      // Without its proposal, or with a program that may still run, the run didn't end as it should have.
      const wrong = [notSaved, stopped.status === "rejected" && t("ai.run.notStopped", { why: errorText(stopped.reason) })].filter(Boolean);
      if (wrong.length > 0) {
        message = sentences([end === "failed" && message, ...wrong]);
        end = "failed";
      }
      const session = attempt?.session?.();
      if (session) settings.onEvent({ type: "session", ...session });
      const cost: RunCost = attempt?.cost() ?? NO_COST;
      const event: EndEvent = { type: "end", end, ...(message && { message }), ...(log && { log }), seconds: (performance.now() - started) / 1000, ...cost };
      settings.onEvent(event);
      resolveEnded(event);
    });
  }

  // The program's process number: on Windows the tool box can't find it as its parent.
  const touch = () => writeFile(request.beat, String(attempt?.pid() ?? "")).catch(() => {});
  await touch();
  const beat = setInterval(touch, BEAT_EVERY_MS);
  const look = setInterval(async () => {
    for (const [id, at] of due) {
      if (performance.now() < at || !waiting.has(id)) continue;
      late.add(id);
      void passOn(id, null).catch(() => {});
    }
    const files = await readdir(request.questions).catch(() => []);
    await messages.look(files);
    for (const file of files) {
      const [, id, kind] = /^(.+)\.(question|change|reply)\.json$/.exec(file) ?? [];
      if (!id || asked.has(id)) continue;
      asked.add(id);
      // It counts as waiting while it is read, so no other look ends the run for time meanwhile.
      wait(id);
      const text = await readFile(path.join(request.questions, file), "utf8").catch(() => undefined);
      if (text === undefined) {
        // Another program may hold the file for a moment, such as a virus scanner on Windows: the next look reads it.
        asked.delete(id);
        waiting.delete(id);
        continue;
      }
      // A damaged one still gets its answer, so Kinora never waits for nothing.
      const content: unknown = await Promise.resolve(text).then(JSON.parse).catch(() => undefined);
      if (kind === "change") void takeChange(id, content);
      else if (kind === "reply") void takeReply(id, content);
      else takeQuestion(id, content);
    }
    // Only after the folder: a question asked just before the time was up still counts, such as when this computer stood still.
    if (quiet() > settings.quietLimitMs) finish("time-limit");
  }, LOOK_EVERY_MS);

  /** Writes the answer to question or change `id` in one step, so the tool box never reads half a file. */
  const writeAnswer = async (id: string, answer: string | null, check?: string) => {
    const file = path.join(request.questions, `${id}.answer.json`);
    const temp = `${file}.${randomUUID()}.tmp`;
    await writeFile(temp, JSON.stringify({ format: 1, answer, ...(check !== undefined && { check }) }));
    await rename(temp, file);
  };
  /** When the time to answer each question is up. */
  const due = new Map<string, number>();
  /** Questions nobody answered in time. An answer that still comes must say it was too late. */
  const late = new Set<string>();
  /** Passes on the answer to question `id`. False when it no longer waits for one. */
  const passOn = async (id: string, answer: string | null) => {
    if (!answered(id)) return false;
    emit({ type: "answer", id, answer });
    await writeAnswer(id, answer);
    return true;
  };
  /** Asks the engineer a question of the tool box's. One that doesn't fit its shape gets no answer, and Kinora goes on. */
  const takeQuestion = (id: string, content: unknown) => {
    const { data: question } = ToolboxQuestion.safeParse(content);
    if (question) {
      const asked = "approved" in question ? { question: approvedQuestion(question.approved) } : { question: question.question, several: question.several, recommended: question.recommended, set: question.set };
      emit({ type: "question", id, options: question.options, ...asked });
      return void due.set(id, performance.now() + request.answerWithin * 1000);
    }
    answered(id);
    void writeAnswer(id, null).catch(() => {});
  };
  /** Hands a change of the tool box's to the helper and writes its answer once it has one. */
  const takeChange = async (id: string, content: unknown) => {
    const parsed = ToolboxChange.safeParse(content);
    let answer: string | null | { answer: string; check?: string };
    if (!parsed.success) answer = `Kinemate couldn't read the change: ${parsed.error.issues[0]?.message}`;
    else if (!settings.onChange) answer = "This run can't change anything.";
    else answer = await settings.onChange(id, parsed.data, abort.signal).catch((error: unknown) => `Kinemate couldn't make the change: ${errorInEnglish(error)}`);
    answered(id);
    const [words, check] = answer !== null && typeof answer === "object" ? [answer.answer, answer.check] : [answer, undefined];
    if (!ended) await writeAnswer(id, words, check).catch(() => {});
  };

  /** Hands the answer to the run's one question to the helper, and tells the tool box what it said. */
  const takeReply = async (id: string, content: unknown) => {
    const parsed = ToolboxReply.safeParse(content);
    let words: string;
    if (!parsed.success) words = `Kinemate couldn't read the answer: ${parsed.error.issues[0]?.message}`;
    else if (!settings.onReply) words = "This run has no question to answer.";
    else words = await settings.onReply(parsed.data).catch((error: unknown) => `Kinemate couldn't take the answer: ${errorInEnglish(error)}`);
    answered(id);
    if (!ended) await writeAnswer(id, words).catch(() => {});
  };

  const permit: AttemptInput["permit"] = async (toolId, tool, input) => {
    if (settings.ask === "web" ? tool.kind === "toolbox" : !settings.ask && runsWithoutAsking(tool)) return true;
    // Kinora has no other tool. Should one ever be asked for, the engineer decides.
    const id = toolId ?? randomUUID();
    // Ready for the answer before anyone hears the question: the answer may come at once.
    const allowed = new Promise<boolean>((resolve) => permits.set(id, resolve));
    wait(id);
    emit({ type: "permission", id, words: toolWords(tool.name, input).words });
    const allow = await allowed;
    permits.delete(id);
    answered(id);
    emit({ type: "permitted", id, allow });
    return allow;
  };

  /** One start of the program, until it says how it ended. An ending that rejects is a failed turn. */
  const once = (prompt: string, resume?: string, before?: SessionTotal): Promise<Ending> => {
    tools = new ToolUses();
    attempt = talk.start({ prompt, resume, before, settings, work, request, tools, emit, working, permit, signal: abort.signal });
    return attempt.ending.catch((error: unknown): Ending => ({ end: "failed", message: errorText(error) }));
  };

  // A program that can't even start, such as without its API key, fails the start itself, and
  // leaves nothing running and no heartbeat behind.
  let first: Promise<Ending>;
  try {
    first = once(settings.message, settings.resume, settings.before);
  } catch (error) {
    ended = true;
    clearInterval(beat);
    clearInterval(look);
    abort.abort();
    await rm(request.beat, { force: true }).catch(() => {});
    throw error;
  }

  void (async () => {
    let ending: Ending;
    try {
      ending = await first;
      // The session couldn't go on before Kinora did anything, such as when its file is gone, it was
      // kept on another computer, or the new model refused it: start a new one from the chat so far.
      if (held && ending.end === "failed" && !ended) {
        held = undefined;
        await attempt?.stop();
        // What the old try was writing went with it.
        working();
        // A Stop while the old try ended starts nothing new.
        if (!ended) ending = await once(settings.fresh ?? settings.message);
      }
    } catch (error) {
      // From here the caller has the run, so a start that fails ends it as a failed run.
      ending = { end: "failed", message: errorText(error) };
    }
    finish(ending.end, ending.message, ending.log);
  })();

  return {
    ended: endedPromise,
    stop: (end = "stopped") => finish(end),
    answer: async (id, answer) => (await passOn(id, answer)) || !late.has(id),
    permit: (id, allow) => permits.get(id)?.(allow),
    messages: talk.capabilities.messages,
    offer: async (wanted) => {
      if (talk.capabilities.messages !== "next-answer") return [];
      const taken = ended ? [] : await messages.offer(wanted);
      if (!ended) return taken;
      // It is ending: only then is it sure which ones Kinora got in the last moment.
      await endedPromise;
      return [];
    },
    pid: () => attempt?.pid(),
    models: () => Object.fromEntries(attempt?.models() ?? []),
  };
}
