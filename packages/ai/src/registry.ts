import type { ProviderKind } from "@kinemate/schema";
import { acpAdapter } from "./acp/adapter.ts";
import type { AcpConnection } from "./acp/run.ts";
import type { Adapter, Run, RunSettings } from "./adapter.ts";
import { claudeAdapter } from "./claude/adapter.ts";
import type { ClaudeConnection } from "./claude/run.ts";

/** What a run needs to reach the AI, as the adapter of its `kind` found it with `connect`. */
export type Connection = ClaudeConnection | AcpConnection;

/**
 * Each way to the AI in settings.json, and the adapter that serves it: your own Claude Code in its
 * two ways, and the programs that speak the Agent Client Protocol (ACP).
 */
const ADAPTERS = {
  "claude-code": claudeAdapter("claude-code"),
  "api-key": claudeAdapter("api-key"),
  antigravity: acpAdapter("antigravity"),
  "gemini-cli": acpAdapter("gemini-cli"),
  opencode: acpAdapter("opencode"),
} satisfies Record<ProviderKind, Adapter<ClaudeConnection> | Adapter<AcpConnection>>;

/**
 * The adapter for a way to the AI, as settings.json names it. It takes only connections its own
 * `connect` made, which carry its `kind`.
 */
export function adapterFor(kind: ProviderKind): Adapter<Connection> {
  return ADAPTERS[kind] as unknown as Adapter<Connection>;
}

/** Starts one turn of a chat with the adapter the connection came from. */
export function startRun(settings: RunSettings, connection: Connection): Promise<Run> {
  return adapterFor(connection.kind).startRun(settings, connection);
}

/**
 * Deletes a chat's session once the chat is deleted, so nothing of it stays behind. `folder` is the
 * one the chat's runs worked in. Each adapter is asked once: one that doesn't know the session lets it be.
 */
export async function forgetSession(id: string, folder: string): Promise<void> {
  const forgets = new Set(Object.values(ADAPTERS).map((adapter) => adapter.forgetSession));
  await Promise.all([...forgets].map((forget) => forget(id, folder)));
}
