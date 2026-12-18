import type { CheckPassed, CheckProblem, CheckStep, Fix, ProblemKind } from "@kinemate/schema";

/** What each problem says by default, and the one thing to do about it. */
const PROBLEMS: Record<ProblemKind, { message: string; fix: Fix | null }> = {
  missing: {
    message: "Kinemate can't find Claude Code on this computer.",
    fix: { label: "Install Claude Code", href: "https://code.claude.com/docs/en/setup" },
  },
  "signed-out": {
    message: "Claude Code is installed, but you are not signed in.",
    fix: { label: "Sign in", action: "sign-in", command: "claude auth login" },
  },
  "key-rejected": {
    message: "This key was rejected.",
    fix: { label: "Get a new key", href: "https://platform.claude.com/settings/keys" },
  },
  "usage-limit": {
    message: "You reached your Claude usage limit.",
    fix: null,
  },
  billing: {
    message: "Your API account has no credit.",
    fix: { label: "Add credit", href: "https://platform.claude.com/settings/billing" },
  },
  "too-old": {
    message: "Your Claude Code is too old for Kinemate.",
    fix: { label: "Open a terminal and run", command: "claude update" },
  },
  keychain: {
    message: "The keychain didn't let Kinemate save or read your key.",
    fix: null,
  },
  failed: {
    message: "Something went wrong.",
    fix: null,
  },
};

export const NO_SAVED_KEY = "No API key is saved in your keychain. Enter it again.";

export function passed(step: CheckStep, detail: string): CheckPassed {
  return { step, ok: true, detail };
}

/**
 * A failed tick. Leave out `message` to use the problem's usual words, and `fix` for its usual fix,
 * which are Claude Code's: another program gives its own.
 */
export function problem(step: CheckStep, kind: ProblemKind, message?: string, fix?: Fix | null): CheckProblem {
  return { step, ok: false, problem: kind, message: message ?? PROBLEMS[kind].message, fix: fix === undefined ? PROBLEMS[kind].fix : fix };
}

export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
