import { z } from "zod";

/**
 * How Kinemate talks to the AI. Matches `provider.kind` in settings.json. Your own Claude Code, with
 * your sign-in or an API key; or another program that speaks the Agent Client Protocol (ACP):
 * Antigravity (`agy`), Gemini CLI or OpenCode; or Codex, through its app server.
 */
export const ProviderKind = z.enum(["claude-code", "api-key", "antigravity", "gemini-cli", "opencode", "codex"]);
export type ProviderKind = z.infer<typeof ProviderKind>;

/** True for the two ways to Claude: your own Claude Code with its sign-in, or with an Anthropic API key. */
export const isClaude = (kind: ProviderKind | null | undefined): kind is "claude-code" | "api-key" => kind === "claude-code" || kind === "api-key";

/** One tick on the setup screen. */
export const CheckStep = z.enum(["installed", "signed-in", "test-question", "key-works", "key-saved"]);
export type CheckStep = z.infer<typeof CheckStep>;

/** The three ticks for each way of talking to the AI, in the order they run. */
export const CHECK_STEPS = {
  "claude-code": ["installed", "signed-in", "test-question"],
  "api-key": ["installed", "key-works", "key-saved"],
  antigravity: ["installed", "signed-in", "test-question"],
  "gemini-cli": ["installed", "signed-in", "test-question"],
  opencode: ["installed", "signed-in", "test-question"],
  codex: ["installed", "signed-in", "test-question"],
} as const satisfies Record<ProviderKind, readonly CheckStep[]>;

/**
 * A screen asks for one tick. `apiKey` is the key typed on the screen, for API key mode only. A tick
 * never saves the way it tests, nor a typed key but in Claude's "key-saved" tick: the screen saves
 * them once the last tick passed.
 */
export const CheckRequest = z
  .object({ mode: ProviderKind, step: CheckStep, apiKey: z.string().min(1).max(500).optional() })
  .refine(({ mode, step }) => (CHECK_STEPS[mode] as readonly CheckStep[]).includes(step), {
    message: "This tick isn't part of this way of talking to the AI.",
    path: ["step"],
  });
export type CheckRequest = z.infer<typeof CheckRequest>;

/** What went wrong, so a screen can show the right fix. */
export const ProblemKind = z.enum([
  "missing", // Claude Code isn't installed, or Kinemate can't find it
  "signed-out", // Claude Code is installed, but no one is signed in
  "key-rejected", // the API key was refused
  "usage-limit", // the plan's limit is reached; the message says when it resets, if known
  "billing", // the API account has no credit
  "too-old", // Claude Code must be updated
  "keychain", // the keychain refused to save or read
  "failed", // anything else, in Claude Code's own words
]);
export type ProblemKind = z.infer<typeof ProblemKind>;

/**
 * The one thing to do next: sign in with one click, open a page, or run a command in a terminal.
 * Signing in also names the command, as a second way for people who prefer a terminal.
 */
export const Fix = z.union([
  z.object({ label: z.string(), action: z.literal("sign-in"), command: z.string() }),
  z.object({ label: z.string(), href: z.url() }),
  z.object({ label: z.string(), command: z.string() }),
]);
export type Fix = z.infer<typeof Fix>;

/** One tick's result. `detail` is a short note for a tick, such as "Claude Code 2.1.337". */
export const CheckPassed = z.object({ step: CheckStep, ok: z.literal(true), detail: z.string() });
export type CheckPassed = z.infer<typeof CheckPassed>;

export const CheckProblem = z.object({
  step: CheckStep,
  ok: z.literal(false),
  problem: ProblemKind,
  message: z.string(),
  fix: Fix.nullable(),
});
export type CheckProblem = z.infer<typeof CheckProblem>;

export const CheckResult = z.discriminatedUnion("ok", [CheckPassed, CheckProblem]);
export type CheckResult = z.infer<typeof CheckResult>;

/** How a way to the AI reaches it: with an API key Kinemate keeps in the keychain, or with the program's own sign-in. */
export const ProviderVia = z.enum(["key", "sign-in"]);
export type ProviderVia = z.infer<typeof ProviderVia>;

/**
 * An AI that works. `account` is the email you signed in with, such as to Claude Code: shown, never
 * saved. `runsOn` says where it runs when that isn't the program's own service, such as a provider of
 * your own in your Codex settings, or that a service you named is not used, as its key is missing.
 * `via` says if it runs with a saved API key or a sign-in, for a way that takes either.
 */
const ProviderReady = z.object({ state: z.literal("ready"), kind: ProviderKind, version: z.string(), account: z.string().optional(), runsOn: z.string().optional(), via: ProviderVia.optional() });

/** An AI that doesn't work yet, with the tick that says why. */
const ProviderProblem = z.object({ state: z.literal("problem"), kind: ProviderKind, check: CheckProblem });

/** The quiet status for the AI button. Finding it never asks the AI anything. */
export const ProviderStatus = z.discriminatedUnion("state", [z.object({ state: z.literal("not-chosen") }), ProviderReady, ProviderProblem]);
export type ProviderStatus = z.infer<typeof ProviderStatus>;

/**
 * One AI on the list in Settings › AI, chosen or not: its quiet status, whether it takes an API key
 * that Kinemate keeps in the keychain, and whether one is saved there now. The key itself never leaves the helper.
 */
export const ProviderEntry = z.object({
  kind: ProviderKind,
  status: z.discriminatedUnion("state", [ProviderReady, ProviderProblem]),
  takesKey: z.boolean(),
  keySaved: z.boolean(),
});
export type ProviderEntry = z.infer<typeof ProviderEntry>;

/** How a sign-in ended. */
export const SignInEnd = z.enum(["signed-in", "cancelled", "timed-out", "failed"]);
export type SignInEnd = z.infer<typeof SignInEnd>;

/**
 * The sign-in that Kinemate starts in your own Claude Code. Claude Code opens your browser at
 * Claude's sign-in page. When it ends, `check` is a fresh "You are signed in" tick, and
 * `message` is Claude Code's own words when it failed.
 */
export const SignInState = z.discriminatedUnion("state", [
  z.object({ state: z.literal("idle") }),
  z.object({ state: z.literal("waiting") }),
  z.object({ state: z.literal("done"), ended: SignInEnd, message: z.string().nullable(), check: CheckResult }),
]);
export type SignInState = z.infer<typeof SignInState>;
