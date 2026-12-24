import type { CheckResult, ProviderKind } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { acpAdapter } from "./acp/adapter.ts";
import type { AcpConnection } from "./acp/run.ts";
import type { Adapter, Capabilities, Run, RunSettings } from "./adapter.ts";
import { claudeAdapter } from "./claude/adapter.ts";
import type { ClaudeConnection } from "./claude/run.ts";
import { codexAdapter } from "./codex/adapter.ts";
import { deleteSecret } from "./keychain.ts";
import { saveKeyThatWorked } from "./key-check.ts";
import { problem } from "./problems.ts";
import { forgetQuietStatus } from "./status.ts";
import type { CodexConnection } from "./codex/run.ts";

/** What a run needs to reach the AI, as the adapter of its `kind` found it with `connect`. */
export type Connection = ClaudeConnection | AcpConnection | CodexConnection;

/**
 * Each way to the AI in settings.json, and the adapter that serves it: your own Claude Code in its
 * two ways, the programs that speak the Agent Client Protocol (ACP), and Codex.
 */
const ADAPTERS = {
  "claude-code": claudeAdapter("claude-code"),
  "api-key": claudeAdapter("api-key"),
  antigravity: acpAdapter("antigravity"),
  "gemini-cli": acpAdapter("gemini-cli"),
  opencode: acpAdapter("opencode"),
  codex: codexAdapter(),
} satisfies Record<ProviderKind, Adapter<ClaudeConnection> | Adapter<AcpConnection> | Adapter<CodexConnection>>;

/**
 * The adapter for a way to the AI, as settings.json names it. It takes only connections its own
 * `connect` made, which carry its `kind`.
 */
export function adapterFor(kind: ProviderKind): Adapter<Connection> {
  return ADAPTERS[kind] as unknown as Adapter<Connection>;
}

/** What the way to the AI can do with this connection, such as Codex on a ChatGPT plan or on an API key. */
export function capabilitiesOf(connection: Connection): Capabilities {
  const adapter = adapterFor(connection.kind);
  return adapter.capabilitiesFor?.(connection) ?? adapter.capabilities;
}

/**
 * Deletes the saved API key of a way to the AI from the keychain, for Remove key. Claude Code in API
 * key mode then can't reach the AI at all; the others go back to their own sign-in.
 */
export async function deleteProviderKey(kind: ProviderKind): Promise<void> {
  const secret = adapterFor(kind).keySecret;
  if (secret) await deleteSecret(secret);
  // The status said "with your key", or a keychain problem: the next one must look again.
  forgetQuietStatus();
}

/**
 * Saves the key typed for a way to the AI once its test question passed with it, for the screen's
 * newest try only. Claude Code saves its key with its own "key-saved" tick instead.
 */
export async function saveProviderKey(kind: ProviderKind, apiKey: string): Promise<CheckResult> {
  const secret = adapterFor(kind).keySecret;
  if (!secret) return problem("test-question", "failed", t("ai.problems.takesNoKey"));
  const result = await saveKeyThatWorked(secret, apiKey, "test-question");
  // The status said "signed in" without the key: the next one must look again.
  forgetQuietStatus();
  return result;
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
