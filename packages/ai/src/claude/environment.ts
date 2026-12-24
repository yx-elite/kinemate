import { readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { t } from "@kinemate/words";
import { CLAUDE_CODE, type ClaudeKind } from "./kind.ts";

/**
 * Settings that a running Claude Code session leaves behind. Kinemate may itself be started
 * from a Claude Code terminal, and these would confuse the Claude Code that Kinemate starts.
 * Every other `CLAUDE_CODE_` name counts as one of these too, unless `kept` below names it.
 */
const SESSION_LEFTOVERS = ["CLAUDECODE", "CLAUDE_AGENT_SDK_VERSION", "CLAUDE_PID", "CLAUDE_EFFORT"];
const SESSION_PREFIX = "CLAUDE_CODE_";

/** For each mode: `CLAUDE_CODE_` settings that a person sets on purpose, and sign-ins that must not leak in. */
const RULES: Record<ClaudeKind, { kept: string[]; removed: string[] }> = {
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
  // CLAUDE_CODE_OAUTH_TOKEN goes too, because this list doesn't keep it. Another address goes
  // as well: Kinemate's key goes only to Anthropic.
  "api-key": {
    kept: ["CLAUDE_CODE_GIT_BASH_PATH"],
    removed: ["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "ANTHROPIC_BASE_URL"],
  },
};

/** The names Kinemate takes from the `env` block of your Claude Code settings: where Claude Code runs, its sign-in there, and its models. */
const YOUR_PROVIDER = /^(?:ANTHROPIC_BASE_URL|ANTHROPIC_AUTH_TOKEN|ANTHROPIC_MODEL|ANTHROPIC_DEFAULT_[A-Z0-9_]+_MODEL)$/;

/**
 * The model service you chose in your own Claude Code settings, such as a gateway: only
 * `ANTHROPIC_BASE_URL`, `ANTHROPIC_AUTH_TOKEN`, `ANTHROPIC_MODEL` and `ANTHROPIC_DEFAULT_*_MODEL` from
 * the `env` block of `settings.json` in your Claude Code folder (`CLAUDE_CONFIG_DIR`, else `~/.claude`).
 * Runs load none of your Claude Code settings, so these reach Claude Code through its environment.
 * Nothing else of the file is read, and nothing of it is ever logged.
 */
export function yourClaudeProvider(source: NodeJS.ProcessEnv = process.env, home: string = os.homedir()): Record<string, string> {
  const folder = source.CLAUDE_CONFIG_DIR?.trim() || path.join(home, ".claude");
  let settings: unknown;
  try {
    // A file saved with a byte-order mark, as some Windows editors do, is still JSON.
    settings = JSON.parse(readFileSync(path.join(folder, "settings.json"), "utf8").replace(/^\uFEFF/, ""));
  } catch {
    return {};
  }
  const env = settings !== null && typeof settings === "object" ? (settings as { env?: unknown }).env : undefined;
  if (env === null || typeof env !== "object") return {};
  return Object.fromEntries(Object.entries(env).filter((entry): entry is [string, string] => YOUR_PROVIDER.test(entry[0]) && typeof entry[1] === "string" && entry[1].trim() !== ""));
}

/** The host Claude Code runs on when it isn't Anthropic's own service, such as a gateway, from `ANTHROPIC_BASE_URL`. */
export function gatewayHost(env: Record<string, string | undefined>): string | undefined {
  const address = env.ANTHROPIC_BASE_URL?.trim();
  if (!address) return undefined;
  try {
    const { host } = new URL(address);
    return host && host !== "api.anthropic.com" ? host : undefined;
  } catch {
    return undefined;
  }
}

/** The words that say where Claude Code runs when your settings send it through another service. */
export const claudeRunsOnWords = (host: string) => t("ai.runsOn", { host, program: CLAUDE_CODE });

/**
 * The full environment for Claude Code. The Agent SDK replaces the environment completely, so
 * this starts from yours and takes out what doesn't belong. On Windows, names ignore case. With your
 * sign-in it then adds the model service you chose in your Claude Code settings (`yours`); an API key
 * of Kinemate's goes only to Anthropic.
 */
export function cleanEnvironment(
  mode: ClaudeKind,
  apiKey: string | undefined,
  source: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform,
  yours: Record<string, string> = mode === "claude-code" ? yourClaudeProvider(source) : {},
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
  } else {
    Object.assign(clean, yours);
  }
  return clean;
}

/** The host your Claude Code settings or your environment send Claude Code to instead of Anthropic, such as a gateway. */
export const yourGateway = (): string | undefined => gatewayHost(cleanEnvironment("claude-code", undefined));
