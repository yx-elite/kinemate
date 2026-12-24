import type { CheckResult } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { z } from "zod";
import { cleanEnvironment } from "./environment.ts";
import { CLAUDE_CODE } from "./kind.ts";
import { passed, problem } from "../problems.ts";
import { runProgram } from "@kinemate/programs";

/**
 * The only three things Kinemate reads from `claude auth status --json`. Zod drops every other
 * field, so your organisation and ids never enter Kinemate. The email is shown in the AI menu and
 * never saved.
 */
const LoginStatus = z.object({
  loggedIn: z.boolean(),
  authMethod: z.string().default("none"),
  email: z.string().optional(),
});
type LoginStatus = z.infer<typeof LoginStatus>;

/** Asks Claude Code if you are signed in. Throws when it can't start or gives no clear answer. */
export async function claudeLoginStatus(program: string, env: Record<string, string | undefined>): Promise<LoginStatus> {
  const output = await runProgram(program, ["auth", "status", "--json"], { env, timeoutMs: 10_000 });
  // Signed out, Claude Code still prints the answer, but ends with a non-zero code.
  const answer = LoginStatus.safeParse(parseJson(output.stdout));
  if (answer.success) return answer.data;
  const words = output.stderr.trim() || (output.timedOut ? t("ai.problems.noAnswerWithin", { program: CLAUDE_CODE, seconds: 10 }) : "");
  throw new Error(`${t("ai.problems.unsure", { program: CLAUDE_CODE })} ${words}`.trim());
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** How a sign-in method reads on a tick. Others show as Claude Code names them. */
const signInName = (method: string) => (method === "claude.ai" ? t("ai.passed.claudePlan") : method);

/** The "You are signed in" tick, for the Claude Code at `program`, and the account's email. */
export async function signedIn(program: string): Promise<{ check: CheckResult; email?: string }> {
  const status = await claudeLoginStatus(program, cleanEnvironment("claude-code", undefined));
  if (!status.loggedIn) return { check: problem("signed-in", "signed-out") };
  return { check: passed("signed-in", signInName(status.authMethod)), email: status.email };
}

/** The "You are signed in" tick, for the Claude Code at `program`. */
export async function signedInCheck(program: string): Promise<CheckResult> {
  return (await signedIn(program)).check;
}
