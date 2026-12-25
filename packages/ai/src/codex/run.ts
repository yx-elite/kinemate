import { readdir, rm } from "node:fs/promises";
import path from "node:path";
import { stopProgram } from "@kinemate/programs";
import { type ProviderVia, SessionId, type ToolboxRequest } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { type Capabilities, type Ending, type Run, type RunSettings, withKey } from "../adapter.ts";
import { errorText } from "../problems.ts";
import { isObject, stderrLine } from "../program-lines.ts";
import { RUN_INSTRUCTIONS } from "../run-prompt.ts";
import { type Attempt, type AttemptInput, startRunWith } from "../run.ts";
import { type Tool, TOOLBOX } from "../tools.ts";
import { CodexError, type CodexPeer, type Direction, initialize, openCodex } from "./connection.ts";
import { CODEX, HOME_FOLDER, KEY_VARIABLE, keepRefreshedSignIn, type OwnProvider, type PreparedHome, prepareHome } from "./home.ts";
import { CodexReader, mcpTool } from "./reader.ts";

/**
 * How Codex reaches the AI: your ChatGPT plan, an OpenAI API key, a model provider of your own from
 * your Codex settings, or nothing yet (signed out).
 */
export type CodexAccount = "chatgpt" | "api-key" | "provider" | "signed-out";

/** What a run needs to reach your Codex. */
export type CodexConnection = {
  kind: "codex";
  /** Your Codex. */
  program: string;
  /** Your own Codex folder, which a run copies its sign-in and provider from. */
  yourHome: string;
  account: CodexAccount;
  /** The provider of your own it runs on, when you set one in your Codex settings. */
  provider?: OwnProvider;
  /** How it reaches the AI: with your OpenAI API key saved in the keychain, or with Codex's own sign-in. Left out means sign-in. */
  via?: ProviderVia;
  /** Your saved OpenAI API key, which a run uses instead of Codex's own sign-in. */
  apiKey?: string;
  /** Each frame both ways, as it is, for a recording. */
  onFrame?: (direction: Direction, frame: unknown) => void;
};

/** What Codex can do, by how it reaches the AI. Only a ChatGPT plan has limits Kinemate can show; anything else is paid as it goes. */
export function codexCapabilities(account: CodexAccount): Capabilities {
  const capabilities: Capabilities = { permissionPrompts: true, planLimit: account === "chatgpt", resume: true, webSearch: true, exactCost: false, paysPerRun: false };
  return account === "api-key" || account === "provider" ? withKey(capabilities) : capabilities;
}

/** The environment Codex starts with: yours, with its own folder in place of your Codex folder, and your saved key when it runs with one. */
export function codexEnvironment(prepared: PreparedHome): Record<string, string | undefined> {
  return { ...process.env, CODEX_HOME: prepared.home, ...(prepared.apiKey && { [KEY_VARIABLE]: prepared.apiKey }) };
}

/**
 * The tool box as Codex starts it, as a server in the thread's settings. It asks before each tool
 * only with Ask first; a tool may wait for the engineer as long as a question waits, and more.
 */
export function toolboxServer(python: string, folder: string, request: ToolboxRequest, ask: boolean) {
  return {
    [`mcp_servers.${TOOLBOX}`]: {
      command: python,
      args: ["-m", "kinemate_toolbox", folder],
      env: { PYTHONUTF8: "1" },
      default_tools_approval_mode: ask ? "prompt" : "approve",
      startup_timeout_sec: 60,
      tool_timeout_sec: request.answerWithin + 300,
    },
  };
}

/**
 * Starts a run: your Codex's app server, sealed in a folder of its own (see `home.ts`), with
 * Kinemate's tool box and the web as its only tools. The shared run (`startRunWith`) does the run
 * folder, the clock and the hand-ins; this part only talks to Codex. See "Codex" in docs/ai-provider.md.
 */
export function startCodexRun(settings: RunSettings, connection: CodexConnection): Promise<Run> {
  return startRunWith({ capabilities: codexCapabilities(connection.account), workFolder: "codex", start: (input) => codexAttempt(input, connection) }, settings);
}

/** How long Stop waits for Codex to stop the turn itself, before it ends Codex. */
const INTERRUPT_WAIT_MS = 1000;

/** What Kinemate answers Codex's own approvals: never yes, for anything but the tool box. */
const DECLINE = { decision: "decline" };

/** What a run lends `answerCodex`: whether it was stopped, and the engineer's answer for a tool box tool. */
export type Approver = { aborted: () => boolean; permit: (tool: Tool, input: Record<string, unknown>) => Promise<boolean> };

/**
 * Kinemate's answer to a request from Codex. Kinora acts only through the tool box: Codex's own
 * shell, file changes and wider rights are refused without asking. A tool box tool goes to the
 * engineer as in any other run, and only ever for this once: "for this session" would outlast Ask
 * first turned on later. Another server's tool is refused.
 */
export async function answerCodex(method: string, params: Record<string, unknown>, approver: Approver): Promise<unknown> {
  switch (method) {
    case "item/commandExecution/requestApproval":
    case "item/fileChange/requestApproval":
      return DECLINE;
    case "execCommandApproval":
    case "applyPatchApproval":
      return { decision: { denied: { rejection: "Kinora may only use the kinemate tools." } } };
    case "item/permissions/requestApproval":
      return { permissions: {}, scope: "turn" };
    case "mcpServer/elicitation/request": {
      const reply = (action: "accept" | "decline" | "cancel") => ({ action, content: null, _meta: null });
      const meta = isObject(params._meta) ? params._meta : {};
      if (approver.aborted()) return reply("cancel");
      if (meta.codex_approval_kind !== "mcp_tool_call") return reply("decline");
      const tool = mcpTool(params.serverName, meta.tool_name);
      if (tool.kind !== "toolbox") return reply("decline");
      return reply((await approver.permit(tool, isObject(meta.tool_params) ? meta.tool_params : {})) ? "accept" : "decline");
    }
    // Kinora asks the engineer through the tool box's ask_engineer, never through Codex's own question.
    case "item/tool/requestUserInput":
      return { answers: {} };
    default:
      throw new CodexError(-32601, `Kinemate doesn't answer ${method}.`);
  }
}

/** One start of Codex, until it says how the turn ended. */
function codexAttempt(input: AttemptInput, connection: CodexConnection): Attempt {
  const { prompt, resume, before, settings, work, request, tools, emit, working, permit, signal } = input;
  const reader = new CodexReader(settings.model, tools, resume ? before : undefined);
  let peer: CodexPeer | undefined;
  let prepared: PreparedHome | undefined;
  /** True while the turn runs, so Stop asks Codex to stop it. */
  let running = false;
  /** Set by Stop. A Stop that comes before Codex started keeps it from starting. */
  let stopped = false;
  let turnEnded: () => void = () => {};
  const turnDone = new Promise<void>((resolve) => (turnEnded = resolve));

  const answer = (method: string, params: Record<string, unknown>) =>
    answerCodex(method, params, { aborted: () => signal.aborted, permit: (tool, asked) => permit(reader.openCall(tool), tool, asked) });

  const failure = (error: unknown): Ending => {
    if (error instanceof CodexError) return { end: "failed", message: error.message };
    const said = stderrLine(peer?.stderr() ?? "") || errorText(error);
    return { end: "failed", message: t("ai.run.endedEarly", { program: CODEX, why: said }) };
  };

  const ending = (async (): Promise<Ending> => {
    try {
      prepared = await prepareHome(connection.yourHome, path.join(work, HOME_FOLDER), connection.apiKey);
      if (stopped || signal.aborted) return { end: "stopped" };
      peer = openCodex(
        connection.program,
        { cwd: work, env: codexEnvironment(prepared) },
        {
          notification(method, params) {
            if (reader.atWork(method, params)) working();
            for (const event of reader.read(method, params)) emit(event);
            if (method === "turn/completed" && reader.ending) turnEnded();
          },
          request: answer,
          frame: connection.onFrame,
        },
      );
      const ended = peer.exited.then(() => Promise.reject(new Error(stderrLine(peer?.stderr() ?? "") || t("ai.problems.ended", { program: CODEX }))));
      ended.catch(() => {});
      await initialize(peer);
      const thread = {
        cwd: work,
        approvalPolicy: "on-request",
        approvalsReviewer: "user",
        sandbox: "read-only",
        config: toolboxServer(settings.python, settings.folder, request, !!settings.ask),
        ...(settings.model && { model: settings.model }),
      };
      // A thread keeps Kinora's instructions from its start: going on from it gives none.
      const opened = resume
        ? await peer.request<{ thread?: { id?: string }; model?: string }>("thread/resume", { threadId: resume, excludeTurns: true, ...thread })
        : await peer.request<{ thread?: { id?: string }; model?: string }>("thread/start", { ...thread, developerInstructions: RUN_INSTRUCTIONS });
      const id = opened?.thread?.id;
      if (!id) throw new Error(t("ai.run.noThread", { program: CODEX }));
      reader.thread = id;
      if (opened.model) reader.model = opened.model;
      if (!resume && SessionId.safeParse(id).success) emit({ type: "session", id });
      if (stopped) return { end: "stopped" };

      running = true;
      const started = await peer.request<{ turn?: { id?: string } }>("turn/start", {
        threadId: id,
        input: [{ type: "text", text: prompt, text_elements: [] }],
        ...(settings.effort && { effort: settings.effort }),
      });
      if (typeof started?.turn?.id === "string") reader.turn ??= started.turn.id;
      await Promise.race([turnDone, ended]);
      running = false;
      for (const event of reader.flush()) emit(event);
      emit({ type: "cost", ...reader.cost() });
      return reader.ending ?? { end: "failed", message: t("ai.run.noReason", { program: CODEX }) };
    } catch (error) {
      running = false;
      for (const event of reader.flush()) emit(event);
      return reader.ending ?? reader.lastError() ?? failure(error);
    }
  })();

  return {
    ending,
    pid: () => peer?.child.pid,
    async stop() {
      stopped = true;
      // Asks Codex to stop the turn, then ends it and all it started, such as the tool box.
      if (peer && running && reader.thread && reader.turn && peer.child.exitCode === null) {
        const interrupt = peer.request<unknown>("turn/interrupt", { threadId: reader.thread, turnId: reader.turn }).catch(() => {});
        await Promise.race([interrupt.then(() => turnDone), new Promise((resolve) => setTimeout(resolve, INTERRUPT_WAIT_MS))]);
      }
      await stopProgram(peer?.child);
      if (prepared) await keepRefreshedSignIn(connection.yourHome, prepared).catch(() => {});
    },
    cost: () => reader.cost(),
    models: () => reader.byModel(),
    session: () => (reader.thread && SessionId.safeParse(reader.thread).success ? { id: reader.thread, total: reader.total() } : undefined),
  };
}

/**
 * Deletes a chat's Codex thread once the chat is deleted: its file in the chat's own Codex folder.
 * A thread that is already gone is fine.
 */
export async function forgetCodexThread(id: string, folder: string): Promise<void> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return;
  const sessions = path.join(folder, HOME_FOLDER, "sessions");
  const files = await readdir(sessions, { recursive: true }).catch(() => []);
  await Promise.all(files.filter((file) => String(file).endsWith(`${id}.jsonl`)).map((file) => rm(path.join(sessions, String(file)), { force: true })));
}
