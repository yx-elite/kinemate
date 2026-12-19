import { type AiModel, type CheckProblem, defaultModelOf, type Fix, type ProviderEntry, type ProviderKind, type RunModel } from "@kinemate/schema";
import type { DotState } from "@/components/status-dot";

/** The AIs you can pick in Settings › AI. Claude Code is one of them, in its two ways: your sign-in or an API key. */
export type ProviderId = Exclude<ProviderKind, "api-key">;

export type ProviderInfo = {
  id: ProviderId;
  name: string;
  /** What it is, in one short line. */
  text: string;
  /** How to get it when it isn't on this computer: a command for a terminal, and another for Windows when it differs. */
  install: { label: string; command: string; windows?: string };
  /** The API key it can run with, kept in the keychain: the way that uses it, whose key it is, and how such a key starts. */
  key?: { mode: ProviderKind; name: string; maker: string; starts?: string };
  /** Where it differs from the others, in a few words, with a command to copy when it has one. */
  note?: { label: string; text: string; command?: string };
};

const RUN = "Open a terminal and run";

/** Each AI, in the order the list shows them. */
export const PROVIDERS: readonly ProviderInfo[] = [
  {
    id: "claude-code",
    name: "Claude Code",
    text: "Your own Claude Code, with your Claude plan or a key.",
    install: { label: RUN, command: "npm install -g @anthropic-ai/claude-code" },
    key: { mode: "api-key", name: "Anthropic API key", maker: "an Anthropic", starts: "sk-ant-" },
  },
  {
    id: "codex",
    name: "Codex",
    text: "Your own Codex, with your ChatGPT plan or a key.",
    install: { label: RUN, command: "npm install -g @openai/codex" },
    key: { mode: "codex", name: "OpenAI API key", maker: "an OpenAI" },
    note: { label: "Web search", text: "Ask first doesn't cover web search on Codex." },
  },
  {
    id: "antigravity",
    name: "Antigravity",
    text: "Your own Antigravity, with your Google sign-in or a key.",
    install: {
      label: RUN,
      command: "curl -fsSL https://antigravity.google/cli/install.sh | bash",
      windows: 'powershell -NoProfile -ExecutionPolicy Bypass -Command "irm https://antigravity.google/cli/install.ps1 | iex"',
    },
    key: { mode: "antigravity", name: "Gemini API key", maker: "a Gemini" },
  },
  {
    id: "gemini-cli",
    name: "Gemini CLI",
    text: "Your own Gemini CLI, with your Google sign-in or a key.",
    install: { label: RUN, command: "npm install -g @google/gemini-cli" },
    key: { mode: "gemini-cli", name: "Gemini API key", maker: "a Gemini" },
  },
  {
    id: "opencode",
    name: "OpenCode",
    text: "Your own OpenCode, with the services you set up in it.",
    install: { label: RUN, command: "npm install -g opencode-ai" },
    note: { label: "Services", text: "Add services with", command: "opencode auth login" },
  },
];

/** Each way to the AI by name, as the Usage page and the side panel name it: an AI by its own name, and Claude Code's key way as "API key". */
export const KIND_NAMES = { ...Object.fromEntries(PROVIDERS.map(({ id, name }) => [id, name])), "api-key": "API key" } as Record<ProviderKind, string>;

/** The AI on the list that a way to the AI belongs to: an API key is Claude Code's other way. */
export const idOf = (kind: ProviderKind): ProviderId => (kind === "api-key" ? "claude-code" : kind);

export const infoOf = (kind: ProviderKind): ProviderInfo => PROVIDERS.find((info) => info.id === idOf(kind))!;

/** The way a listed AI runs now: Claude Code with your API key while that is the way you chose, else its own name. */
export const kindOf = (id: ProviderId, chosen: ProviderKind | null): ProviderKind => (id === "claude-code" && chosen === "api-key" ? "api-key" : id);

const PROBLEM_WORDS: Partial<Record<CheckProblem["problem"], string>> = { missing: "Not installed", "signed-out": "Not signed in", "too-old": "Needs an update" };

/**
 * A listed AI in a few words and a dot: its version and how it is signed in, or what it lacks. Only
 * the one you use shows a problem in red; another that isn't set up is just not there yet.
 */
export function summaryOf(entry: ProviderEntry | undefined, active: boolean): { dot: DotState | null; text: string } {
  if (!entry) return { dot: null, text: "Checking…" };
  const { status } = entry;
  if (status.state === "ready") return { dot: "ok", text: `${status.version} · ${status.via === "key" || status.kind === "api-key" ? "API key" : "Signed in"}`.replace(/^ · /, "") };
  const missing = status.check.problem === "missing";
  return { dot: active && !missing ? "bad" : "empty", text: PROBLEM_WORDS[status.check.problem] ?? "Needs a fix" };
}

/** The one line under a listed AI's status: where it runs, who is signed in, or what is wrong. */
export function detailOf(entry: ProviderEntry | undefined): string | undefined {
  if (!entry) return undefined;
  const { status } = entry;
  if (status.state === "problem") return status.check.message;
  if (status.runsOn) return status.runsOn;
  if (status.via === "key" || status.kind === "api-key") return "Runs with your API key from the keychain.";
  return status.account ? `Signed in as ${status.account}.` : "Signed in. Run a full test any time.";
}

/** A problem's fix. A missing program gets its install command for this system, which says more than a link to a page. */
export function fixOf(problem: CheckProblem, info: ProviderInfo, windows: boolean): Fix | null {
  if (problem.problem !== "missing") return problem.fix;
  const { label, command, windows: onWindows } = info.install;
  return { label, command: windows && onWindows ? onWindows : command };
}

/** The first check of a typed key, done on the screen before anything is sent: a key that can't be its maker's. */
export function keyProblem(key: string, { maker, starts }: NonNullable<ProviderInfo["key"]>): string | undefined {
  return !starts || key.trim().startsWith(starts) ? undefined : `This isn't ${maker} API key. It starts with ${starts}.`;
}

/**
 * The model a run on `kind` uses: the one you picked for this AI, else Kinemate's usual one on
 * Claude, else the first the AI offers. An AI that can't list its models gets its own default
 * (none): never another AI's model.
 */
export function modelFor(saved: RunModel | undefined, offered: readonly AiModel[], kind: ProviderKind): RunModel | undefined {
  const usual = defaultModelOf(kind);
  return saved ?? offered.find((model) => model.id === usual)?.id ?? offered[0]?.id ?? usual;
}
