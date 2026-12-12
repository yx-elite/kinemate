import os from "node:os";
import { type Query, query } from "@anthropic-ai/claude-agent-sdk";
import { stopProgram } from "@kinemate/programs";
import type { ProviderKind } from "@kinemate/schema";
import { claudeProcess } from "./claude-process.ts";
import { cleanEnvironment } from "./environment.ts";

const TIME_LIMIT_MS = 15_000;

/** A message that never comes: Claude Code starts and answers `initialize`, but is never asked anything. */
async function* nothing(): AsyncGenerator<never> {
  await new Promise(() => undefined);
}

/**
 * Starts your Claude Code sealed, with no tools, settings or saved session, lets `use` ask it
 * something that needs no message, such as its models or your plan, and ends it. Nothing is sent to
 * the AI, so this costs nothing. It gives up after 15 s.
 */
export async function askQuietly<T>(program: string, mode: ProviderKind, apiKey: string | undefined, use: (session: Query) => Promise<T>): Promise<T> {
  const abort = new AbortController();
  const claude = claudeProcess(() => undefined);
  const timer = setTimeout(() => abort.abort(), TIME_LIMIT_MS);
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
    return await use(session);
  } finally {
    clearTimeout(timer);
    abort.abort();
    await stopProgram(claude.child());
  }
}
