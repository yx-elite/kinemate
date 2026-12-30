import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { t } from "@kinemate/words";
import { parse, stringify, type TomlTable } from "smol-toml";
import { isObject } from "../program-lines.ts";

// Codex runs with a folder of its own for every chat (CODEX_HOME), never with yours. Your MCP
// servers, AGENTS.md, skills, hooks and plugins stay out of Kinora's runs. Only your sign-in and the
// model provider you chose in your own Codex settings come along. See "Codex" in docs/ai-provider.md.

/** Its name in every message. */
export const CODEX = "Codex";

/** The name of the chat's own Codex folder, inside the folder the chat's runs work in. */
export const HOME_FOLDER = "codex-home";

/** The provider Codex names when you set none of your own. */
const OPENAI = "openai";

/**
 * What Kinemate sets in every run's own Codex settings, so Codex is Kinora and nothing else: no
 * shell, no image viewer (it reads any picture on your disk without asking), no subagents, no
 * plugins, apps, hooks, skills or project instructions, and no history of what you typed. Kinora's instructions and the tool box come with `thread/start`.
 */
export const SEALED: TomlTable = {
  project_doc_max_bytes: 0,
  include_permissions_instructions: false,
  web_search: "live",
  history: { persistence: "none" },
  agents: { enabled: false },
  skills: { include_instructions: false },
  features: { shell_tool: false, view_image: false, apps: false, plugins: false, hooks: false, image_generation: false, computer_use: false, browser_use: false, goals: false, memories: false },
};

/** Your own Codex folder: `CODEX_HOME` when you set one, else `.codex` in your home folder. */
export function yourCodexHome(env: NodeJS.ProcessEnv = process.env, home = os.homedir()): string {
  const set = env.CODEX_HOME?.trim();
  if (!set) return path.join(home, ".codex");
  // Codex takes "~" as your home folder; a program started without a shell gets it as it is.
  return set === "~" || set.startsWith("~/") || set.startsWith("~\\") ? path.join(home, set.slice(1)) : set;
}

/** A model provider of your own from your Codex settings, such as one a switcher tool set. */
export type OwnProvider = { id: string; host: string };

/** The parts of your Codex settings a run takes: the provider you chose, its model, and the provider's own table. */
export type YourChoice = { provider?: string; model?: string; table?: TomlTable };

/** Reads your Codex settings, or nothing when there are none or they can't be read. */
export async function readYourChoice(yourHome: string): Promise<YourChoice> {
  const text = await readFile(path.join(yourHome, "config.toml"), "utf8").catch(() => undefined);
  if (text === undefined) return {};
  let toml: TomlTable;
  try {
    toml = parse(text);
  } catch {
    // Codex itself refuses settings it can't read, and says why when it starts.
    return {};
  }
  const provider = typeof toml.model_provider === "string" && toml.model_provider.trim() ? toml.model_provider.trim() : undefined;
  const model = typeof toml.model === "string" && toml.model.trim() ? toml.model.trim() : undefined;
  const tables = isObject(toml.model_providers) ? toml.model_providers : {};
  const table = provider && isObject(tables[provider]) ? (tables[provider] as TomlTable) : undefined;
  return { ...(provider && { provider }), ...(model && { model }), ...(table && { table }) };
}

/**
 * The provider of your own a run uses, with the host it runs on, such as "api.example.com" from its
 * address. Undefined when Codex runs on OpenAI, as it does when you chose nothing else.
 */
export function ownProvider(choice: YourChoice): OwnProvider | undefined {
  if (!choice.provider || choice.provider === OPENAI) return undefined;
  const address = typeof choice.table?.base_url === "string" ? choice.table.base_url : undefined;
  let host: string | undefined;
  try {
    host = address ? new URL(address).host : undefined;
  } catch {
    host = undefined;
  }
  const name = typeof choice.table?.name === "string" && choice.table.name.trim() ? choice.table.name.trim() : undefined;
  return { id: choice.provider, host: host || name || choice.provider };
}

/** The words that say where Codex runs when it runs on a provider of your own. */
export const runsOnWords = (provider: OwnProvider) => t("ai.runsOn", { host: provider.host, program: CODEX });

/** The settings file of a run's own Codex folder: `SEALED`, and your provider and model when you chose them. */
export function privateConfig(choice: YourChoice): string {
  const table: TomlTable = {
    ...(choice.provider && { model_provider: choice.provider }),
    ...(choice.model && { model: choice.model }),
    ...SEALED,
    ...(choice.provider && choice.table && { model_providers: { [choice.provider]: choice.table } }),
  };
  return `# Kinora's own Codex settings. Kinemate writes this file before every run: changes are lost.\n${stringify(table)}\n`;
}

/**
 * The environment name Codex reads your saved OpenAI API key from. Codex's app server takes no key
 * from its environment for OpenAI itself, so a run with the key goes to OpenAI through a provider of
 * Kinemate's own (`KEY_PROVIDER`) that names this variable. The key is never written to a file.
 */
export const KEY_VARIABLE = "KINEMATE_OPENAI_API_KEY";

/** The provider a run with your saved OpenAI API key uses: OpenAI's own service, with the key from `KEY_VARIABLE`. */
const KEY_PROVIDER: YourChoice = {
  provider: "kinemate-openai-key",
  table: { name: "OpenAI", base_url: "https://api.openai.com/v1", env_key: KEY_VARIABLE, wire_api: "responses" },
};

/** Your choice with a saved key: OpenAI through `KEY_PROVIDER`, and your model when you chose it for OpenAI. */
function keyChoice(yours: YourChoice): YourChoice {
  const onOpenAi = !yours.provider || yours.provider === OPENAI;
  return { ...KEY_PROVIDER, ...(onOpenAi && yours.model && { model: yours.model }) };
}

/** A run's own Codex folder, ready: the provider it runs on, if one of yours, the sign-in it got, and the saved key it runs with. */
export type PreparedHome = { home: string; provider?: OwnProvider; signIn?: string; apiKey?: string };

/** The Codex folders a Codex works in now, each with the folder of yours its sign-in came from. */
const inUse = new Map<PreparedHome, string>();

let turns = Promise.resolve();
/** Runs `work` once all before it is done. Two hand-overs of a sign-in at once could put the older one back, and a run that starts meanwhile would copy the old one. */
function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const done = turns.then(work);
  turns = done.then(() => {}, () => {});
  return done;
}

/**
 * Makes the chat's own Codex folder `home` ready for a run: writes its settings from yours
 * (`privateConfig`) and copies your sign-in (`auth.json`), when you have one. Nothing else of
 * yours is copied. Gives the sign-in as copied, so `keepRefreshedSignIn` can tell a change. When
 * yours is gone or can't be read, such as after `codex logout`, the copy an earlier run left goes too.
 * With `apiKey`, your saved OpenAI key, it runs on OpenAI with the key instead, and copies no sign-in.
 * Several runs may go on at once: a sign-in another one renewed meanwhile comes back to yours first, so this one never starts on the old one.
 */
export async function prepareHome(yourHome: string, home: string, apiKey?: string): Promise<PreparedHome> {
  await mkdir(home, { recursive: true, mode: 0o700 });
  const yours = await readYourChoice(yourHome);
  const choice = apiKey ? keyChoice(yours) : yours;
  await writeFile(path.join(home, "config.toml"), privateConfig(choice), { mode: 0o600 });
  const signIn = apiKey ? undefined : await inTurn(() => newestSignIn(yourHome));
  const copy = path.join(home, "auth.json");
  if (signIn === undefined) await rm(copy, { force: true });
  else await writeFile(copy, signIn, { mode: 0o600 });
  const provider = apiKey ? undefined : ownProvider(choice);
  const prepared = { home, ...(provider && { provider }), ...(signIn !== undefined && { signIn }), ...(apiKey && { apiKey }) };
  if (signIn !== undefined) inUse.set(prepared, yourHome);
  return prepared;
}

/**
 * Codex may renew a ChatGPT sign-in during a run, and the old one may then stop working. When the
 * run's copy changed and yours is still the one copied, the renewed one goes back to your Codex
 * folder, so your own Codex stays signed in. A sign-in you changed meanwhile is left as it is. Call it once the run's Codex ended.
 */
export async function keepRefreshedSignIn(yourHome: string, prepared: PreparedHome): Promise<void> {
  inUse.delete(prepared);
  await inTurn(() => giveBack(yourHome, prepared));
}

/** Your sign-in, once what the runs that go on renewed is back in your folder. */
async function newestSignIn(yourHome: string): Promise<string | undefined> {
  for (const [other, from] of [...inUse]) if (from === yourHome) await giveBack(yourHome, other).catch(() => {});
  return readFile(path.join(yourHome, "auth.json"), "utf8").catch(() => undefined);
}

async function giveBack(yourHome: string, prepared: PreparedHome): Promise<void> {
  if (prepared.signIn === undefined) return;
  const renewed = await readFile(path.join(prepared.home, "auth.json"), "utf8").catch(() => undefined);
  if (renewed === undefined || renewed === prepared.signIn) return;
  const yours = path.join(yourHome, "auth.json");
  // A name of its own: two runs ending at once never write into the same file. Written before yours
  // is looked at, so only a moment stands between the look and the swap.
  const temp = `${yours}.${randomUUID()}.tmp`;
  try {
    await writeFile(temp, renewed, { mode: 0o600 });
    if ((await readFile(yours, "utf8").catch(() => undefined)) !== prepared.signIn) return;
    await rename(temp, yours);
    prepared.signIn = renewed;
  } finally {
    await rm(temp, { force: true });
  }
}
