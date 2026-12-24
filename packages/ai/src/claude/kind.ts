import type { ProviderKind } from "@kinemate/schema";

/** The two ways of running your own Claude Code: with your own sign-in and plan, or with your Anthropic API key. */
export type ClaudeKind = Extract<ProviderKind, "claude-code" | "api-key">;

/** Its name in every message. */
export const CLAUDE_CODE = "Claude Code";
