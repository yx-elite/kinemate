import type { ProviderKind } from "@kinemate/schema";

/**
 * The name of Kinemate's agent: the chat, its tool box and what it knows about machines. The
 * screens use it wherever the agent speaks, asks or works. The engine that runs it is named only
 * where it matters, such as the AI settings and `ENGINES` below, so a new engine adds one line.
 */
export { AGENT } from "@kinemate/words";

/** The engine the agent runs on, for each way to the AI, as "Runs on Claude" says it. */
export const ENGINES: Record<ProviderKind, string> = {
  "claude-code": "Claude",
  "api-key": "Claude",
  codex: "Codex",
  antigravity: "Antigravity",
  "gemini-cli": "Gemini",
  opencode: "OpenCode",
};
