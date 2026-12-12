import os from "node:os";
import { query } from "@anthropic-ai/claude-agent-sdk";
import { stopProgram } from "@kinemate/programs";
import { type AiModel, AiModels, type ProviderKind, RunEffort } from "@kinemate/schema";
import { claudeProcess } from "./claude-process.ts";
import { cleanEnvironment } from "./environment.ts";

const LIST_TIME_LIMIT_MS = 15_000;

/** A message that never comes: Claude Code starts and answers `initialize`, but is never asked anything. */
async function* nothing(): AsyncGenerator<never> {
  await new Promise(() => undefined);
}

/**
 * The models your Claude Code offers, as its own model menu lists them, each with the efforts it
 * takes. Claude Code starts sealed and sends its list when it starts, before any message, so this
 * costs nothing. A name such as "opus" becomes the model it stands for, and "Default" is left out,
 * because its model is listed too.
 */
export async function listModels(program: string, mode: ProviderKind, apiKey?: string): Promise<AiModel[]> {
  const abort = new AbortController();
  const claude = claudeProcess(() => undefined);
  const timer = setTimeout(() => abort.abort(), LIST_TIME_LIMIT_MS);
  try {
    const session = query({
      prompt: nothing(),
      options: {
        pathToClaudeCodeExecutable: program,
        settingSources: [],
        tools: [],
        skills: [],
        mcpServers: {},
        strictMcpConfig: true,
        persistSession: false,
        cwd: os.tmpdir(),
        env: cleanEnvironment(mode, apiKey),
        abortController: abort,
        spawnClaudeCodeProcess: claude.spawn,
      },
    });
    const listed = new Map<string, AiModel>();
    for (const row of await session.supportedModels()) {
      const id = row.resolvedModel ?? row.value;
      if (row.value === "default" || listed.has(id)) continue;
      const efforts = (row.supportedEffortLevels ?? []).flatMap((effort) => RunEffort.safeParse(effort).data ?? []);
      listed.set(id, { id, name: row.displayName, about: row.description, efforts });
    }
    return AiModels.parse([...listed.values()]);
  } finally {
    clearTimeout(timer);
    abort.abort();
    await stopProgram(claude.child());
  }
}
