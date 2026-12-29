import { type InitializeResponse, type LoadSessionResponse, type NewSessionResponse, type PromptResponse, RequestError, type ResumeSessionResponse, type SessionConfigOption } from "@agentclientprotocol/sdk/unstable";
import { stopProgram } from "@kinemate/programs";
import { type ProviderVia, SessionId } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { type Ending, type Run, type RunSettings, withKey } from "../adapter.ts";
import { errorText } from "../problems.ts";
import { priceOf } from "../prices.ts";
import { type Direction, isObject, stderrLine } from "../program-lines.ts";
import { type Attempt, type AttemptInput, noPriceWords, startRunWith } from "../run.ts";
import { type AcpPeer, initializeParams, openAcp } from "./connection.ts";
import { type AcpKind, type AcpProgram, ACP_PROGRAMS } from "./programs.ts";
import { AcpReader } from "./reader.ts";
import { choices, configOption, goOnWith, launchArgs, NoInstructions, placeInstructions, sessionMeta, toolboxServer } from "./session.ts";

/** What a run needs to reach an ACP program: which one, where it is and, when it takes one, a saved API key. */
export type AcpConnection = {
  kind: AcpKind;
  program: string;
  /** How it reaches the AI: with the saved API key, or with the program's own sign-in. Left out means sign-in. */
  via?: ProviderVia;
  apiKey?: string;
  /** Each frame both ways, as it is, for a recording. */
  onFrame?: (direction: Direction, frame: unknown) => void;
};

/** The environment the program starts with: yours, its own extras and, when one is saved, its API key. */
export function acpEnvironment(spec: AcpProgram, apiKey?: string): Record<string, string | undefined> {
  return { ...process.env, ...spec.env, ...(apiKey && spec.apiKey && { [spec.apiKey.env]: apiKey }) };
}

/** True when an error from the program says no one is signed in: ACP's "auth required", or HTTP 401. */
export function signedOutError(error: unknown): boolean {
  return error instanceof RequestError && (error.code === -32000 || error.code === 401);
}

/** The words of an error from the program, its details too. */
export function errorWords(error: unknown): string {
  if (!(error instanceof RequestError)) return errorText(error);
  const data = error.data;
  const more = typeof data === "string" ? data : isObject(data) && typeof data.message === "string" ? data.message : isObject(data) && typeof data.details === "string" ? data.details : undefined;
  return more && !error.message.includes(more) ? `${error.message}: ${more}` : error.message;
}

/** True when an error says the quota of the account or the model ran out. */
export function quotaError(spec: AcpProgram, error: unknown): boolean {
  return (error instanceof RequestError && error.code === 429) || !!spec.quotaWords?.test(errorWords(error));
}

/**
 * Starts a run: the program over ACP, with Kinemate's tool box and the web as its only tools. The
 * shared run (`startRunWith`) does the run folder, the clock and the hand-ins; this part only talks
 * to the program. See "ACP programs" in docs/ai-provider.md.
 */
export function startAcpRun(settings: RunSettings, connection: AcpConnection): Promise<Run> {
  const spec = ACP_PROGRAMS[connection.kind];
  return startRunWith({ capabilities: connection.apiKey ? withKey(spec.capabilities) : spec.capabilities, workFolder: spec.kind, start: (input) => acpAttempt(spec, input, connection) }, settings);
}

/** How a turn ended, by the reason the program gave. */
function endingOf(stopReason: unknown, said?: Ending): Ending {
  switch (stopReason) {
    case "end_turn":
      return said ?? { end: "done" };
    case "cancelled":
      return { end: "stopped" };
    case "refusal":
      return { end: "failed", message: t("ai.run.refused") };
    case "max_tokens":
      return { end: "failed", message: t("ai.run.tooLong") };
    case "max_turn_requests":
      return { end: "failed", message: t("ai.run.tooManySteps") };
    default:
      return said ?? { end: "failed", message: t("ai.run.unknownEnd", { reason: String(stopReason) }) };
  }
}

/** One start of the program, until it says how the turn ended. */
function acpAttempt(spec: AcpProgram, input: AttemptInput, connection: AcpConnection): Attempt {
  const { prompt, resume, before, settings, work, tools, emit, working, permit, signal } = input;
  const reader = new AcpReader(spec, settings.model, tools, resume ? before : undefined);
  let peer: AcpPeer | undefined;
  let session: string | undefined;
  /** While a loaded session plays the chat back, its updates are old: none reach the chat. */
  let replaying = false;
  let signedOut = false;
  /** True while the turn runs, so Stop asks the program to cancel it. */
  let prompting = false;
  /** Set by Stop. A Stop that comes before the program started keeps it from starting. */
  let stopped = false;

  const answer = async (params: Record<string, unknown>) => {
    const call = isObject(params.toolCall) ? params.toolCall : {};
    const options = (Array.isArray(params.options) ? params.options : []).filter(isObject);
    const pick = (...kinds: string[]) => options.find((option) => kinds.includes(String(option.kind)))?.optionId;
    const reject = () => {
      const id = pick("reject_once", "reject_always");
      return id === undefined ? { outcome: { outcome: "cancelled" } } : { outcome: { outcome: "selected", optionId: id } };
    };
    if (signal.aborted) return { outcome: { outcome: "cancelled" } };
    const tool = reader.toolFor(call);
    // Kinora acts only through the tool box and looks things up on the web: any other tool of the
    // program's own, such as its shell or its file editing, is refused without asking.
    if (tool.kind === "other") return reject();
    const id = typeof call.toolCallId === "string" ? call.toolCallId : undefined;
    if (!(await permit(id, tool, reader.inputFor(call)))) return reject();
    // Only ever "once": a program may keep an "always" past this run, and then Ask first, turned on
    // later, would never be asked again. A program that offers no "once" is refused.
    const allow = pick("allow_once");
    return allow === undefined ? reject() : { outcome: { outcome: "selected", optionId: allow } };
  };

  const failure = (error: unknown): Ending => {
    if (signedOut || signedOutError(error)) return { end: "failed", message: t("ai.run.signInAgain", { program: spec.name }) };
    if (quotaError(spec, error)) return { end: "plan-limit", message: errorWords(error) };
    if (error instanceof NoInstructions) return { end: "failed", message: error.message };
    if (error instanceof RequestError) return { end: "failed", message: errorWords(error) };
    // The program ended in the middle of the turn, or couldn't start.
    const said = stderrLine(peer?.stderr() ?? "") || errorText(error);
    return { end: "failed", message: t("ai.run.endedEarly", { program: spec.name, why: said }) };
  };

  const ending = (async (): Promise<Ending> => {
    try {
      await placeInstructions(spec, work, !!connection.apiKey, settings.instructions);
      const args = await launchArgs(spec, work, connection.apiKey);
      // The run's own Stop counts too: a new try made while the old one ended must not start. Checked
      // after the last wait, so a Stop during it never leaves a program running that no one stops.
      if (stopped || signal.aborted) return { end: "stopped" };
      peer = openAcp(
        connection.program,
        args,
        { cwd: work, env: acpEnvironment(spec, connection.apiKey) },
        {
          update(params) {
            if (replaying || params.sessionId !== session || !isObject(params.update)) return;
            if (reader.atWork(params.update)) working();
            for (const event of reader.read(params.update)) emit(event);
          },
          permission: answer,
          otherLine(line) {
            if (!spec.signedOutLine?.test(line)) return;
            // Signed out, it waits for a code that never comes: end it, so the turn ends now.
            signedOut = true;
            void stopProgram(peer?.child);
          },
          frame: connection.onFrame,
        },
      );
      const { agent } = peer;
      const initialized = await agent.request<InitializeResponse>("initialize", initializeParams());
      const mcpServers = [toolboxServer(settings.python, settings.folder)];
      let options: SessionConfigOption[] | null | undefined;
      if (resume) {
        const how = goOnWith(spec, initialized);
        if (!how) throw new Error(t("ai.run.noResume", { program: spec.name }));
        session = resume;
        const params = { sessionId: resume, cwd: work, mcpServers, ...sessionMeta(spec, initialized, false) };
        if (how === "load") replaying = true;
        const went = how === "load" ? await agent.request<LoadSessionResponse>("session/load", params) : await agent.request<ResumeSessionResponse>("session/resume", params);
        replaying = false;
        options = went.configOptions;
      } else {
        const made = await agent.request<NewSessionResponse>("session/new", { cwd: work, mcpServers, ...sessionMeta(spec, initialized, true, settings.instructions) });
        session = made.sessionId;
        options = made.configOptions;
        if (SessionId.safeParse(session).success) emit({ type: "session", id: session });
      }
      reader.model = await choose(peer, session, options, settings) ?? reader.model;
      // The program kept its own model, such as when it doesn't offer the one chosen: with no price for
      // that one, Kinemate's estimate would stay at 0 and the spending limit would never stop the run.
      if (settings.spendingLimitUsd !== undefined && !spec.capabilities.exactCost && !priceOf(reader.model)) return { end: "failed", message: noPriceWords(reader.model) };

      prompting = true;
      // A turn that ended in an error ended too: Stop then has nothing to cancel.
      const response = await agent.request<PromptResponse>("session/prompt", { sessionId: session, prompt: [{ type: "text", text: prompt }] }).finally(() => {
        prompting = false;
      });
      // Updates sent before the answer are handled first.
      await new Promise((resolve) => setImmediate(resolve));
      for (const event of reader.finish(response.usage, response._meta)) emit(event);
      return endingOf(response.stopReason, reader.ending);
    } catch (error) {
      for (const event of reader.flush()) emit(event);
      return reader.ending ?? failure(error);
    }
  })();

  return {
    ending,
    pid: () => peer?.child.pid,
    async stop() {
      stopped = true;
      // Asks the program to stop the turn, then ends it and all it started, such as the tool box. In
      // between, the program tells what the turn cost.
      if (peer && session && prompting && peer.child.exitCode === null) {
        const cancel = peer.agent.notify("session/cancel", { sessionId: session }).catch(() => {});
        await Promise.race([cancel.then(() => ending), new Promise((resolve) => setTimeout(resolve, 300))]);
      }
      await stopProgram(peer?.child);
    },
    cost: () => reader.cost(),
    models: () => reader.byModel(),
    session: () => (session && SessionId.safeParse(session).success ? { id: session, total: reader.total() } : undefined),
  };
}

/**
 * Chooses the model and the effort the engineer chose, when the program offers them as choices.
 * A model it doesn't offer leaves its own default. Gives the model the run uses, as far as known.
 */
async function choose(peer: AcpPeer, sessionId: string, options: SessionConfigOption[] | null | undefined, settings: RunSettings): Promise<string | undefined> {
  const model = configOption(options, "model");
  const effort = configOption(options, "thought_level");
  let used = model?.currentValue;
  if (model && model.currentValue !== settings.model && choices(model).some(({ value }) => value === settings.model)) {
    await peer.agent.request<unknown>("session/set_config_option", { sessionId, configId: model.id, value: settings.model });
    used = settings.model;
  }
  if (effort && settings.effort && effort.currentValue !== settings.effort && choices(effort).some(({ value }) => value === settings.effort)) {
    await peer.agent.request<unknown>("session/set_config_option", { sessionId, configId: effort.id, value: settings.effort });
  }
  return used;
}
