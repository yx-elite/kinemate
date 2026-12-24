import type { CheckPassed, CheckProblem, CheckStep, Fix, ProblemKind } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { CLAUDE_CODE } from "./claude/kind.ts";

/** What each problem says by default, and the one thing to do about it. */
function usual(kind: ProblemKind): { message: string; fix: Fix | null } {
  const program = CLAUDE_CODE;
  switch (kind) {
    case "missing":
      return { message: t("ai.problems.missing", { program }), fix: installFix(program, "https://code.claude.com/docs/en/setup") };
    case "signed-out":
      return { message: t("ai.problems.signedOut", { program }), fix: { label: t("ai.fixes.signIn"), action: "sign-in", command: "claude auth login" } };
    case "key-rejected":
      return { message: t("ai.problems.keyRejected"), fix: { label: t("ai.fixes.newKey"), href: "https://platform.claude.com/settings/keys" } };
    case "usage-limit":
      return { message: t("ai.problems.usageLimit", { program: "Claude" }), fix: null };
    case "billing":
      return { message: t("ai.problems.billing"), fix: { label: t("ai.fixes.addCredit"), href: "https://platform.claude.com/settings/billing" } };
    case "too-old":
      return { message: t("ai.problems.tooOld", { program }), fix: runFix("claude update") };
    case "keychain":
      return { message: t("ai.problems.keychain"), fix: null };
    case "failed":
      return { message: t("ai.problems.failed"), fix: null };
  }
}

/** A button that opens the page a program is installed from. */
export const installFix = (program: string, href: string): Fix => ({ label: t("ai.fixes.install", { program }), href });

/** A command to run in a terminal, or to type into the program `inside` once it runs there. */
export const runFix = (command: string, inside?: string): Fix => ({ label: inside ? t("ai.fixes.runInside", { command: inside }) : t("ai.fixes.run"), command });

export function passed(step: CheckStep, detail: string): CheckPassed {
  return { step, ok: true, detail };
}

/**
 * A failed tick. Leave out `message` to use the problem's usual words, and `fix` for its usual fix,
 * which are Claude Code's: another program gives its own.
 */
export function problem(step: CheckStep, kind: ProblemKind, message?: string, fix?: Fix | null): CheckProblem {
  const { message: words, fix: next } = usual(kind);
  return { step, ok: false, problem: kind, message: message ?? words, fix: fix === undefined ? next : fix };
}

export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** What an error says, in English when it can: for Kinora. */
export function errorInEnglish(error: unknown): string {
  return error instanceof Error && "english" in error && typeof error.english === "string" ? error.english : errorText(error);
}
