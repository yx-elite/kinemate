import type { ProviderKind } from "@kinemate/schema";
import type { Adapter, Run, RunSettings } from "./adapter.ts";
import { claudeAdapter } from "./claude/adapter.ts";
import type { ClaudeConnection } from "./claude/run.ts";

/** What a run needs to reach the AI, as the adapter of its `kind` found it with `connect`. */
export type Connection = ClaudeConnection;

/** Each way to the AI in settings.json, and the adapter that serves it. Both ways today are your own Claude Code. */
const ADAPTERS: Record<ProviderKind, Adapter<Connection>> = {
  "claude-code": claudeAdapter("claude-code"),
  "api-key": claudeAdapter("api-key"),
};

/** The adapter for a way to the AI, as settings.json names it. */
export function adapterFor(kind: ProviderKind): Adapter<Connection> {
  return ADAPTERS[kind];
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
