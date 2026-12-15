import { randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { type CanUseTool, deleteSession, type Options, query, type SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import { stopProgram } from "@kinemate/programs";
import { Proposal, type ProviderKind, type RunEffort, type RunEnd, type RunEvent, type SessionTotal, type Tokens, ToolboxChange, ToolboxQuestion, ToolboxRequest } from "@kinemate/schema";
import { claudeProcess } from "./claude-process.ts";
import { cleanEnvironment } from "./environment.ts";
import { errorText } from "./problems.ts";
import { RUN_INSTRUCTIONS } from "./run-prompt.ts";
import { type Ending, RunReader, TOOLBOX, TOOLBOX_TOOLS, toolWords, WEB_TOOLS } from "./run-reader.ts";

export type RunSettings = {
  /** Your Claude Code. */
  program: string;
  mode: ProviderKind;
  /** API key mode only. */
  apiKey?: string;
  /** The Python that runs the tool box: the worker's, in `.venv`. */
  python: string;
  /** The run folder on this computer, which already holds the tool box's request.json. */
  folder: string;
  /** The run's first message: the timeline now and what the engineer sent, from `turnMessage`. */
  message: string;
  /**
   * The folder Claude Code works in. Claude Code keeps its sessions by folder, so a chat gives every
   * turn the same one. Without it, an empty folder inside the run folder.
   */
  work?: string;
  /** The chat's Claude Code session, which this run goes on from, so Kinora remembers what it looked at and why. */
  resume?: string;
  /** What that session cost so far, as Claude Code last said: it counts a resumed session's earlier turns too. */
  before?: SessionTotal;
  /**
   * The first message when the session can't go on, such as when its file is gone: the chat so far
   * as text, so a new session starts from it. Without it, `message`.
   */
  fresh?: string;
  model: string;
  /** How hard the model thinks, such as "high". Without one, the model's own default. */
  effort?: RunEffort;
  /** Asks the engineer before every tool use, the tool box's too. Without it the tool box's tools run at once. */
  ask?: boolean;
  /** Where a run stops, in US dollars. Without it a run never stops for its cost: a Claude plan has its own limits. */
  spendingLimitUsd?: number;
  /** Time Claude works, not counting time it waits for you. */
  timeLimitMs: number;
  onEvent: (event: RunEvent) => void;
  /**
   * Saves a proposal the moment the tool box took it, and gives its id, such as "p001", for the
   * "proposal" event. Undefined saves nothing. The run ends only after it is done.
   */
  onProposal?: (proposal: Proposal) => Promise<string | undefined>;
  /**
   * Takes a change the tool box hands in to the saved motion, by its id such as "c3": shows it,
   * waits for the engineer when they ask first, makes it, and gives the answer the tool box gets
   * ("Accept", "Reject", or words that say why it couldn't be made), or null for no answer in time.
   * A change that went in may come with `check`, what holds what after it, which the tool box hands
   * on to Kinora. The run's time limit stands still while it waits. `ended` aborts the moment the
   * run is told to end, before its end event: from then on the change must not be made. Without it,
   * every change is refused.
   */
  onChange?: (id: string, change: ToolboxChange, ended: AbortSignal) => Promise<string | null | { answer: string; check: string }>;
  /** Each message Claude Code sends, as it is, for a recording. */
  onMessage?: (message: SDKMessage) => void;
};

export type EndEvent = Extract<RunEvent, { type: "end" }>;

export type Run = {
  /** The end event, once the run ended and Claude Code and the tool box are gone. */
  ended: Promise<EndEvent>;
  /** Ends the run at once: "stopped", "lock-lost" when the builder lock went, or "app-closed" when Kinemate quits. */
  stop(end?: Extract<RunEnd, "stopped" | "lock-lost" | "app-closed">): void;
  /** Answers a question the tool box asked. Null tells Claude to go with its best evidence. */
  answer(id: string, answer: string | null): Promise<void>;
  /** Allows or denies a tool Claude asked to use. */
  permit(id: string, allow: boolean): void;
  /** Claude Code's process number, once it runs. */
  pid(): number | undefined;
  /** The tokens so far, by model, such as "claude-opus-5-5". */
  models(): Record<string, Tokens>;
};

/** What each way of running Claude can do. The page reads these, never the way's name. */
export function runCapabilities(mode: ProviderKind) {
  return { permissionPrompts: true, planLimit: mode === "claude-code", resume: true };
}

/** Events that say nothing of what Claude did, so a resumed session that fails after them can still start again unseen. */
const QUIET: ReadonlySet<RunEvent["type"]> = new Set(["cost", "limit", "session"]);

const LOOK_EVERY_MS = 250;
const BEAT_EVERY_MS = 1000;

/**
 * Starts a run: your own Claude Code, sealed, with Kinemate's tool box and the web as its only
 * tools. The tool box and this runner talk through the run folder: questions and answers, and the
 * heartbeat that tells the tool box the app is still here. With `resume`, it goes on from the chat's
 * Claude Code session, and starts a new one from `fresh` when that can't be done. See
 * docs/ai-runs.md.
 */
export async function startRun(settings: RunSettings): Promise<Run> {
  const request = ToolboxRequest.parse(JSON.parse(await readFile(path.join(settings.folder, "request.json"), "utf8")));
  const work = settings.work ?? path.join(settings.folder, "claude");
  await mkdir(work, { recursive: true });
  await mkdir(request.questions, { recursive: true });

  let reader = new RunReader({ resumed: settings.resume, before: settings.before });
  const abort = new AbortController();
  const started = performance.now();
  let stderr = "";
  const claude = claudeProcess((text) => (stderr += text));
  const asked = new Set<string>();
  const permits = new Map<string, (allow: boolean) => void>();
  let ended = false;

  /** Questions and permissions the engineer hasn't answered. The time limit stands still while there are any. */
  const waiting = new Set<string>();
  let waited = 0;
  let waitingSince: number | undefined;
  const wait = (id: string) => {
    if (waiting.size === 0) waitingSince = performance.now();
    waiting.add(id);
  };
  const answered = (id: string) => {
    if (!waiting.delete(id)) return false;
    if (waiting.size === 0 && waitingSince !== undefined) {
      waited += performance.now() - waitingSince;
      waitingSince = undefined;
    }
    return true;
  };
  const worked = () => {
    const now = performance.now();
    return now - started - waited - (waitingSince === undefined ? 0 : now - waitingSince);
  };

  /** The proposal being saved, if one was handed in. The end waits for it. */
  let handingIn = Promise.resolve();
  /** The proposal file as last saved: a step tool that changed the saved motion instead writes none, so the old one is never saved twice. */
  let handedIn: string | undefined;
  const handIn = async () => {
    try {
      const text = await readFile(request.proposal, "utf8").catch(() => undefined);
      if (text === undefined || text === handedIn) return;
      handedIn = text;
      const proposal = Proposal.parse(JSON.parse(text));
      const id = await settings.onProposal?.(proposal);
      if (id) settings.onEvent({ type: "proposal", proposal: id });
    } catch (error) {
      finish("failed", `Kinemate couldn't save the proposal: ${errorText(error)}`);
    }
  };

  /**
   * Events of a resumed session, held back until Claude does something: when the session can't go
   * on, the run starts again from `fresh`, and the engineer never sees the try that failed.
   */
  let held: RunEvent[] | undefined = settings.resume ? [] : undefined;
  const emit = (event: RunEvent) => {
    if (ended || (event.type === "limit" && !runCapabilities(settings.mode).planLimit)) return;
    if (held && QUIET.has(event.type)) return void held.push(event);
    if (held) {
      const waited = held;
      held = undefined;
      for (const early of waited) emit(early);
    }
    settings.onEvent(event);
    if (event.type === "cost" && !event.usdExact && settings.spendingLimitUsd !== undefined && event.usd > settings.spendingLimitUsd) finish("spending-limit");
    if (event.type === "tool-end" && !event.failed && reader.handsIn(event.id)) handingIn = handingIn.then(handIn);
  };

  let resolveEnded: (event: EndEvent) => void = () => {};
  const endedPromise = new Promise<EndEvent>((resolve) => (resolveEnded = resolve));
  function finish(end: RunEnd, message?: string) {
    if (ended) return;
    // A run that said nothing still tells its cost and its session.
    for (const event of held ?? []) settings.onEvent(event);
    held = undefined;
    for (const event of reader.closeOpen()) settings.onEvent(event);
    ended = true;
    clearInterval(beat);
    clearInterval(look);
    abort.abort();
    for (const deny of permits.values()) deny(false);
    void Promise.all([stopProgram(claude.child()), handingIn]).finally(() => {
      const event: EndEvent = { type: "end", end, ...(message && { message }), seconds: (performance.now() - started) / 1000, ...reader.cost() };
      settings.onEvent(event);
      resolveEnded(event);
    });
  }

  // Claude Code's process number: on Windows the tool box can't find it as its parent.
  const touch = () => writeFile(request.beat, String(claude.child()?.pid ?? "")).catch(() => {});
  await touch();
  const beat = setInterval(touch, BEAT_EVERY_MS);
  const look = setInterval(async () => {
    if (worked() > settings.timeLimitMs) return finish("time-limit");
    for (const file of await readdir(request.questions).catch(() => [])) {
      const [, id, kind] = /^(.+)\.(question|change)\.json$/.exec(file) ?? [];
      if (!id || asked.has(id)) continue;
      asked.add(id);
      const content = JSON.parse(await readFile(path.join(request.questions, file), "utf8"));
      wait(id);
      if (kind === "change") void takeChange(id, content);
      else {
        const question = ToolboxQuestion.parse(content);
        emit({ type: "question", id, question: question.question, options: question.options, several: question.several, recommended: question.recommended, set: question.set });
      }
    }
  }, LOOK_EVERY_MS);

  /** Writes the answer to question or change `id` in one step, so the tool box never reads half a file. */
  const writeAnswer = async (id: string, answer: string | null, check?: string) => {
    const file = path.join(request.questions, `${id}.answer.json`);
    const temp = `${file}.${randomUUID()}.tmp`;
    await writeFile(temp, JSON.stringify({ format: 1, answer, ...(check !== undefined && { check }) }));
    await rename(temp, file);
  };
  /** Hands a change of the tool box's to the helper and writes its answer once it has one. */
  const takeChange = async (id: string, content: unknown) => {
    const parsed = ToolboxChange.safeParse(content);
    let answer: string | null | { answer: string; check: string };
    if (!parsed.success) answer = `Kinemate couldn't read the change: ${parsed.error.issues[0]?.message}`;
    else if (!settings.onChange) answer = "This run can't change the motion.";
    else answer = await settings.onChange(id, parsed.data, abort.signal).catch((error: unknown) => `Kinemate couldn't make the change: ${errorText(error)}`);
    answered(id);
    const [words, check] = answer !== null && typeof answer === "object" ? [answer.answer, answer.check] : [answer, undefined];
    if (!ended) await writeAnswer(id, words, check).catch(() => {});
  };

  const canUseTool: CanUseTool = async (name, input, { toolUseID }) => {
    if (!settings.ask && (TOOLBOX_TOOLS.includes(name) || WEB_TOOLS.includes(name))) return { behavior: "allow", updatedInput: input };
    // Claude has no other tool. Should one ever be asked for, the engineer decides.
    const id = toolUseID ?? randomUUID();
    // Ready for the answer before anyone hears the question: the answer may come at once.
    const allowed = new Promise<boolean>((resolve) => permits.set(id, resolve));
    wait(id);
    emit({ type: "permission", id, words: toolWords(name, input).words });
    const allow = await allowed;
    permits.delete(id);
    answered(id);
    emit({ type: "permitted", id, allow });
    return allow ? { behavior: "allow", updatedInput: input } : { behavior: "deny", message: "The engineer said no." };
  };

  const options: Options = {
    pathToClaudeCodeExecutable: settings.program,
    settingSources: [],
    // Only the web: no shell, no file editing, no agents. Kinora acts only inside the module, through the tool box.
    tools: WEB_TOOLS,
    skills: [],
    mcpServers: {
      [TOOLBOX]: {
        type: "stdio",
        command: settings.python,
        args: ["-m", "kinemate_toolbox", settings.folder],
        env: { PYTHONUTF8: "1" },
        // A tool call may wait for the engineer's answer as long as a question waits, and more.
        timeout: (request.answerWithin + 300) * 1000,
        alwaysLoad: true,
      },
    },
    strictMcpConfig: true,
    // A tool listed here runs without `canUseTool`, so asking first lists none.
    allowedTools: settings.ask ? [] : [...TOOLBOX_TOOLS, ...WEB_TOOLS],
    // Claude Code keeps the chat's session in your Claude Code folder, so the next turn resumes it.
    persistSession: true,
    systemPrompt: RUN_INSTRUCTIONS,
    model: settings.model,
    // Claude thinks before it acts at every effort; the effort says how hard.
    thinking: { type: "adaptive" },
    effort: settings.effort,
    maxBudgetUsd: settings.spendingLimitUsd,
    cwd: work,
    env: cleanEnvironment(settings.mode, settings.apiKey),
    abortController: abort,
    canUseTool,
    spawnClaudeCodeProcess: claude.spawn,
  };

  /** One start of Claude Code, until it says how it ended. */
  const attempt = async (prompt: string, resume?: string): Promise<Ending> => {
    try {
      for await (const message of query({ prompt, options: { ...options, ...(resume && { resume }) } })) {
        settings.onMessage?.(message);
        for (const event of reader.read(message)) emit(event);
        if (reader.ending) return reader.ending;
      }
      return { end: "failed", message: stderr.trim().split("\n").at(-1) || "Claude Code ended without an answer." };
    } catch (error) {
      // After a spending limit the SDK throws, once Claude Code has said so (measured in Step 0).
      return { end: reader.ending?.end ?? "failed", message: reader.ending?.message ?? errorText(error) };
    }
  };

  void (async () => {
    let ending = await attempt(settings.message, settings.resume);
    // The session couldn't go on before Claude did anything, such as when its file is gone, it was
    // kept on another computer, or the new model refused it: start a new one from the chat so far.
    if (held && ending.end === "failed" && !ended) {
      held = undefined;
      await stopProgram(claude.child());
      stderr = "";
      reader = new RunReader();
      ending = await attempt(settings.fresh ?? settings.message);
    }
    finish(ending.end, ending.message);
  })();

  return {
    ended: endedPromise,
    stop: (end = "stopped") => finish(end),
    async answer(id, answer) {
      if (!answered(id)) return;
      emit({ type: "answer", id, answer });
      await writeAnswer(id, answer);
    },
    permit: (id, allow) => permits.get(id)?.(allow),
    pid: () => claude.child()?.pid,
    models: () => Object.fromEntries(reader.byModel()),
  };
}

/**
 * Deletes a chat's Claude Code session from your Claude Code folder once the chat is deleted, so
 * nothing of it stays behind. `folder` is the one the chat's runs worked in. A session that is
 * already gone, or was kept on another computer, is fine.
 */
export async function forgetSession(id: string, folder: string): Promise<void> {
  await deleteSession(id, { dir: folder }).catch(() => {});
}
