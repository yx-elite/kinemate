import { type AiModel, type CheckProblem, defaultModelOf, type Fix, type ProviderEntry, type ProviderKind, type RunModel } from "@kinemate/schema";
import { t } from "@kinemate/words";
import type { ReactElement } from "react";
import type { DotState } from "@/components/status-dot";
import { drawn } from "@/lib/drawn";

/** The AIs you can pick in Settings › AI. Claude Code is one of them, in its two ways: your sign-in or an API key. */
export type ProviderId = Exclude<ProviderKind, "api-key">;

export type ProviderInfo = {
  id: ProviderId;
  name: string;
  /** How to get it when it isn't on this computer: a command for a terminal, and another for Windows when it differs. */
  install: { command: string; windows?: string };
  /** The API key it can run with, kept in the keychain: the way that uses it, whose key it is, and how such a key starts. */
  key?: { mode: ProviderKind; service: string; starts?: "sk-ant-" };
  /** Where it differs from the others, in a few words. One with a command to copy takes it drawn, and puts it where it belongs. */
  note?: { label: () => string; text: () => string } | { label: () => string; text: (command: ReactElement) => ReactElement; command: string };
};

/** Each AI, in the order the list shows them. */
export const PROVIDERS: readonly ProviderInfo[] = [
  {
    id: "claude-code",
    name: "Claude Code",
    install: { command: "npm install -g @anthropic-ai/claude-code" },
    key: { mode: "api-key", service: "Anthropic", starts: "sk-ant-" },
  },
  {
    id: "codex",
    name: "Codex",
    install: { command: "npm install -g @openai/codex" },
    key: { mode: "codex", service: "OpenAI" },
    note: { label: () => t("provider.notes.webSearch.name"), text: () => t("provider.notes.webSearch.about", { program: "Codex" }) },
  },
  {
    id: "antigravity",
    name: "Antigravity",
    install: {
      command: "curl -fsSL https://antigravity.google/cli/install.sh | bash",
      windows: 'powershell -NoProfile -ExecutionPolicy Bypass -Command "irm https://antigravity.google/cli/install.ps1 | iex"',
    },
    key: { mode: "antigravity", service: "Gemini" },
  },
  {
    id: "gemini-cli",
    name: "Gemini CLI",
    install: { command: "npm install -g @google/gemini-cli" },
    key: { mode: "gemini-cli", service: "Gemini" },
  },
  {
    id: "opencode",
    name: "OpenCode",
    install: { command: "npm install -g opencode-ai" },
    note: { label: () => t("provider.notes.services.name"), text: (command) => drawn("provider.notes.services.about", { command }), command: "opencode auth login" },
  },
];

/** The AI on the list that a way to the AI belongs to: an API key is Claude Code's other way. */
export const idOf = (kind: ProviderKind): ProviderId => (kind === "api-key" ? "claude-code" : kind);

export const infoOf = (kind: ProviderKind): ProviderInfo => PROVIDERS.find((info) => info.id === idOf(kind))!;

/** A way to the AI by name, as the Usage page and the side panel name it: an AI by its own name, and Claude Code's key way as "API key". */
export const kindName = (kind: ProviderKind): string => (kind === "api-key" ? t("provider.apiKey") : infoOf(kind).name);

/** The way a listed AI runs now: Claude Code with your API key while that is the way you chose, else its own name. */
export const kindOf = (id: ProviderId, chosen: ProviderKind | null): ProviderKind => (id === "claude-code" && chosen === "api-key" ? "api-key" : id);

/** What an AI lacks, in a few words. */
function lacks(problem: CheckProblem["problem"]): string {
  if (problem === "missing" || problem === "signed-out" || problem === "too-old") return t(`provider.state.${problem}`);
  return t("provider.state.problem");
}

/**
 * A listed AI in a few words and a dot: its version and how it is signed in, or what it lacks. Only
 * the one you use shows a problem in red; another that isn't set up is just not there yet.
 */
export function summaryOf(entry: ProviderEntry | undefined, active: boolean): { dot: DotState | null; text: string } {
  if (!entry) return { dot: null, text: t("provider.state.checking") };
  const { status } = entry;
  if (status.state === "ready") return { dot: "ok", text: [status.version, t(status.via === "key" || status.kind === "api-key" ? "provider.state.withKey" : "provider.state.signedIn")].filter(Boolean).join(" · ") };
  const missing = status.check.problem === "missing";
  return { dot: active && !missing ? "bad" : "empty", text: lacks(status.check.problem) };
}

/** The one line under a listed AI's status: where it runs, who is signed in, or what is wrong. */
export function detailOf(entry: ProviderEntry | undefined): string | undefined {
  if (!entry) return undefined;
  const { status } = entry;
  if (status.state === "problem") return status.check.message;
  if (status.runsOn) return status.runsOn;
  if (status.via === "key" || status.kind === "api-key") return t("provider.detail.withKey");
  return status.account ? t("provider.detail.signedInAs", { account: status.account }) : t("provider.detail.signedIn");
}

/** A problem's fix. A missing program gets its install command for this system, which says more than a link to a page. */
export function fixOf(problem: CheckProblem, info: ProviderInfo, windows: boolean): Fix | null {
  if (problem.problem !== "missing") return problem.fix;
  const { command, windows: onWindows } = info.install;
  return { label: t("ai.fixes.run"), command: windows && onWindows ? onWindows : command };
}

/** The first check of a typed key, done on the screen before anything is sent: a key that can't be its maker's. Only Anthropic's keys start in a way Kinemate knows. */
export function keyProblem(key: string, { starts }: NonNullable<ProviderInfo["key"]>): string | undefined {
  return !starts || key.trim().startsWith(starts) ? undefined : t("ai.problems.notAnthropicKey");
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
