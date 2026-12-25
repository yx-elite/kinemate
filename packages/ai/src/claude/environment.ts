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
  // Your own sign-in. A stray API key would bill you by surprise, so it goes. `modelService` below
  // decides about a token.
  "claude-code": {
    kept: [
      "CLAUDE_CODE_OAUTH_TOKEN",
      "CLAUDE_CODE_USE_BEDROCK",
      "CLAUDE_CODE_USE_VERTEX",
      "CLAUDE_CODE_USE_FOUNDRY",
      "CLAUDE_CODE_GIT_BASH_PATH",
    ],
    removed: ["ANTHROPIC_API_KEY"],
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

/** The names in your shell that belong to one model service: the same ones, and the headers it asks for, which may hold a key. */
const isOfService = (name: string) => YOUR_PROVIDER.test(name) || name === "ANTHROPIC_CUSTOM_HEADERS";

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

/** Whether an address leads anywhere but to Anthropic's own service. One that can't be read does too. */
function leadsElsewhere(address: string | undefined): boolean {
  if (!address?.trim()) return false;
  return !URL.canParse(address) || new URL(address).origin !== "https://api.anthropic.com";
}

/**
 * The model service for your own sign-in, from what your shell and your Claude Code settings name.
 * As in Claude Code itself, your settings win, and one may name the address and the other its token.
 * An address goes only with its token: without one, Claude Code sends your own Claude sign-in there.
 */
function modelService(shell: Record<string, string>, yours: Record<string, string>): Record<string, string> {
  const [shellAddress, yourAddress] = [shell, yours].map((place) => place.ANTHROPIC_BASE_URL?.trim());
  // What your shell names beside another address, such as its token, is for that one only.
  const service = yourAddress && shellAddress && yourAddress !== shellAddress ? { ...yours } : { ...shell, ...yours };
  if (leadsElsewhere(service.ANTHROPIC_BASE_URL)) {
    if (service.ANTHROPIC_AUTH_TOKEN?.trim()) return service;
    // The headers and models named beside the address are for that service too.
    return { ...(!shellAddress && shell), ...(!yourAddress && yours) };
  }
  // On Anthropic's own service, a stray token in your shell would bill you by surprise.
  if (!yours.ANTHROPIC_AUTH_TOKEN) delete service.ANTHROPIC_AUTH_TOKEN;
  return service;
}

/**
 * The full environment for Claude Code. The Agent SDK replaces the environment completely, so
 * this starts from yours and takes out what doesn't belong. On Windows, names ignore case. Your
 * sign-in may run on a model service of your own (`modelService`; `yours` is what your Claude Code
 * settings name); an API key of Kinemate's goes only to Anthropic.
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
  const shell: Record<string, string> = {};
  for (const [name, value] of Object.entries(source)) {
    if (value === undefined || goes(same(name))) continue;
    if (mode === "claude-code" && isOfService(same(name))) shell[same(name)] = value;
    else clean[name] = value;
  }
  if (mode === "claude-code") return { ...clean, ...modelService(shell, yours) };
  if (!apiKey) throw new Error("API key mode needs a key.");
  return { ...clean, ANTHROPIC_API_KEY: apiKey };
}

/** The words that say where your own Claude Code runs when you send it to another service, such as a gateway, and what names it. */
export function claudeRunsOnWords(): string | undefined {
  const yours = yourClaudeProvider();
  const env = cleanEnvironment("claude-code", undefined, process.env, process.platform, yours);
  const host = gatewayHost(env);
  if (!host) return undefined;
  return env.ANTHROPIC_BASE_URL === yours.ANTHROPIC_BASE_URL ? t("ai.runsOn", { host, program: CLAUDE_CODE }) : t("ai.runsOnVariable", { host });
}

/** The words that say your own Claude Code does not run on the service you named, because its token is missing (`modelService`). */
export function claudeRunsNotOnWords(): string | undefined {
  const yours = yourClaudeProvider();
  const host = gatewayHost(yours) ?? gatewayHost(process.env);
  const followed = gatewayHost(cleanEnvironment("claude-code", undefined, process.env, process.platform, yours));
  return host && !followed ? t("ai.runsNotOn", { host }) : undefined;
}
