import { type CanUseTool, deleteSession, type Options, query, type SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import { stopProgram } from "@kinemate/programs";
import type { RunCost, RunEvent } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { CLAUDE_CODE, type ClaudeKind } from "./kind.ts";
import type { Capabilities, Ending, Run, RunSettings } from "../adapter.ts";
import { errorText } from "../problems.ts";
import { RUN_INSTRUCTIONS } from "../run-prompt.ts";
import { type Attempt, type AttemptInput, startRunWith } from "../run.ts";
import { whyNoToolbox } from "../toolbox-failure.ts";
import { TOOLBOX, TOOLBOX_TOOLS } from "../tools.ts";
import { cleanEnvironment } from "./environment.ts";
import { PieceReader } from "./pieces.ts";
import { claudeProcess } from "./process.ts";
import { CLAUDE_WEB_TOOLS, PREFIX, RunReader, toolOf } from "./reader.ts";

/** What a run needs to reach your Claude Code: the program, the way it runs and, in API key mode, the key. */
export type ClaudeConnection = {
  kind: ClaudeKind;
  /** Your Claude Code. */
  program: string;
  /** API key mode only. */
  apiKey?: string;
  /** The host it runs on when your Claude Code settings send it through another service, such as a gateway. */
  runsOn?: string;
  /**
   * The model service from your Claude Code settings as `connect` read it (`yourClaudeProvider`), so
   * the run goes where `runsOn` says even if the file changes in between. Left out, it is read at the start.
   */
  provider?: Record<string, string>;
  /** Each whole message Claude Code sends, as it is, for a recording. The pieces it writes them in are left out. */
  onMessage?: (message: SDKMessage) => void;
};

/** The tool box's tools by Claude Code's names. */
export const CLAUDE_TOOLBOX_TOOLS = TOOLBOX_TOOLS.map((tool) => PREFIX + tool);
/** Claude Code's own web tools: the only ones of its own Kinora gets. */
export const CLAUDE_WEB = [...CLAUDE_WEB_TOOLS.keys()];

/** What each way of running Claude can do. */
export function claudeCapabilities(kind: ClaudeKind, runsOn?: string): Capabilities {
  // Through another service, such as a gateway, each run is paid for as it goes, and there is no Claude
  // plan to read. Claude Code's price is Anthropic's, not that service's, so the cost is an estimate.
  if (runsOn) return { permissionPrompts: true, planLimit: false, resume: true, webSearch: true, exactCost: false, paysPerRun: true, messages: "next-answer" };
  return { permissionPrompts: true, planLimit: kind === "claude-code", resume: true, webSearch: true, exactCost: true, paysPerRun: kind === "api-key", messages: "next-answer" };
}

/**
 * Starts a run: your own Claude Code through the Agent SDK, sealed, with Kinemate's tool box and the
 * web as its only tools. The shared run (`startRunWith`) does the run folder, the clock and the
 * hand-ins; this part only talks to Claude Code. See docs/ai-runs.md.
 */
export function startClaudeRun(settings: RunSettings, connection: ClaudeConnection): Promise<Run> {
  // Claude Code says its own cost at Anthropic's prices and stops at `maxBudgetUsd`, so a run through a gateway is held to the limit by that.
  return startRunWith({ capabilities: claudeCapabilities(connection.kind, connection.runsOn), ownEstimate: true, workFolder: "claude", start: (input) => claudeAttempt(input, connection) }, settings);
}

/** One start of Claude Code, until it says how the turn ended. */
function claudeAttempt({ prompt, resume, before, settings, work, request, tools, emit, working, permit, signal }: AttemptInput, connection: ClaudeConnection): Attempt {
  const reader = new RunReader({ resumed: resume, before }, tools);
  const pieces = new PieceReader();
  let stderr = "";
  const claude = claudeProcess((text) => (stderr += text));
  const abort = new AbortController();
  if (signal.aborted) abort.abort();
  else signal.addEventListener("abort", () => abort.abort(), { once: true });

  // Through another service Claude Code still prices a run at Anthropic's prices, which may not be what you pay.
  const notExact = <T extends RunEvent | RunCost>(cost: T): T => (connection.runsOn && "usdExact" in cost ? { ...cost, usdExact: false } : cost);

  const canUseTool: CanUseTool = async (name, input, { toolUseID }) =>
    (await permit(toolUseID, toolOf(name), input)) ? { behavior: "allow", updatedInput: input } : { behavior: "deny", message: "The engineer said no." };

  const options: Options = {
    pathToClaudeCodeExecutable: connection.program,
    settingSources: [],
    // Only the web: no shell, no file editing, no agents. Kinora acts only inside the module, through the tool box.
    tools: CLAUDE_WEB,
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
    allowedTools: settings.ask ? [] : [...CLAUDE_TOOLBOX_TOOLS, ...CLAUDE_WEB],
    // Claude Code keeps the chat's session in your Claude Code folder, so the next turn resumes it.
    persistSession: true,
    // Without the pieces, nothing comes while Claude writes the input of a tool: 10 minutes for a cycle of a thousand steps, as if it hung.
    includePartialMessages: true,
    systemPrompt: settings.instructions ?? RUN_INSTRUCTIONS,
    model: settings.model,
    // Claude thinks before it acts at every effort; the effort says how hard.
    thinking: { type: "adaptive" },
    effort: settings.effort,
    maxBudgetUsd: settings.spendingLimitUsd,
    cwd: work,
    env: cleanEnvironment(connection.kind, connection.apiKey, process.env, process.platform, connection.provider),
    abortController: abort,
    canUseTool,
    spawnClaudeCodeProcess: claude.spawn,
    ...(resume && { resume }),
  };

  const played = (async (): Promise<Ending> => {
    try {
      for await (const message of query({ prompt, options })) {
        if (message.type === "stream_event") {
          const piece = pieces.read(message.event);
          if (piece) working(piece.tool);
          continue;
        }
        connection.onMessage?.(message);
        // Long thinking says only how much it thought so far, which makes no event.
        if (message.type === "system" && message.subtype === "thinking_tokens") working();
        for (const event of reader.read(message)) emit(notExact(event));
        if (reader.ending) return reader.ending;
      }
      return { end: "failed", message: stderr.trim().split("\n").at(-1) || t("ai.problems.stoppedWithoutAnswer", { program: CLAUDE_CODE }) };
    } catch (error) {
      // After a spending limit the SDK throws, once Claude Code has said so (measured in Step 0).
      return { end: reader.ending?.end ?? "failed", message: reader.ending?.message ?? errorText(error) };
    }
  })();

  return {
    ending: played.then(async (ending) => (reader.noToolbox ? { ...ending, log: await whyNoToolbox(settings.python, settings.folder, reader.noToolbox) } : ending)),
    pid: () => claude.child()?.pid,
    stop: () => stopProgram(claude.child()),
    cost: () => notExact(reader.cost()),
    models: () => reader.byModel(),
    session: () => reader.counted,
  };
}

/**
 * Deletes a chat's Claude Code session from your Claude Code folder once the chat is deleted, so
 * nothing of it stays behind. `folder` is the one the chat's runs worked in. A session that is
 * already gone, or was kept on another computer, is fine.
 */
export async function forgetClaudeSession(id: string, folder: string): Promise<void> {
  await deleteSession(id, { dir: folder }).catch(() => {});
}
