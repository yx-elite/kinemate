import type { ProviderKind } from "@kinemate/schema";

/**
 * Settings that a running Claude Code session leaves behind. Kinemate may itself be started
 * from a Claude Code terminal, and these would confuse the Claude Code that Kinemate starts.
 * Every other `CLAUDE_CODE_` name counts as one of these too, unless `kept` below names it.
 */
const SESSION_LEFTOVERS = ["CLAUDECODE", "CLAUDE_AGENT_SDK_VERSION", "CLAUDE_PID", "CLAUDE_EFFORT"];
const SESSION_PREFIX = "CLAUDE_CODE_";

/** For each mode: `CLAUDE_CODE_` settings that a person sets on purpose, and sign-ins that must not leak in. */
const RULES: Record<ProviderKind, { kept: string[]; removed: string[] }> = {
  // Your own sign-in. A stray API key would bill you by surprise, so it goes.
  "claude-code": {
    kept: [
      "CLAUDE_CODE_OAUTH_TOKEN",
      "CLAUDE_CODE_USE_BEDROCK",
      "CLAUDE_CODE_USE_VERTEX",
      "CLAUDE_CODE_USE_FOUNDRY",
      "CLAUDE_CODE_GIT_BASH_PATH",
    ],
    removed: ["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN"],
  },
  // Only the key you gave. Every other sign-in goes, so the check proves this key.
  // CLAUDE_CODE_OAUTH_TOKEN goes too, because this list doesn't keep it.
  "api-key": {
    kept: ["CLAUDE_CODE_GIT_BASH_PATH"],
    removed: ["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN"],
  },
};

/**
 * The full environment for Claude Code. The Agent SDK replaces the environment completely, so
 * this starts from yours and takes out what doesn't belong. On Windows, names ignore case.
 */
export function cleanEnvironment(
  mode: ProviderKind,
  apiKey: string | undefined,
  source: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform,
): Record<string, string> {
  const same = (name: string) => (platform === "win32" ? name.toUpperCase() : name);
  const rules = RULES[mode];
  const kept = new Set(rules.kept);
  const removed = new Set([...SESSION_LEFTOVERS, ...rules.removed]);
  const goes = (name: string) => removed.has(name) || (name.startsWith(SESSION_PREFIX) && !kept.has(name));

  const clean: Record<string, string> = {};
  for (const [name, value] of Object.entries(source)) {
    if (value !== undefined && !goes(same(name))) clean[name] = value;
  }
  if (mode === "api-key") {
    if (!apiKey) throw new Error("API key mode needs a key.");
    clean.ANTHROPIC_API_KEY = apiKey;
  }
  return clean;
}
