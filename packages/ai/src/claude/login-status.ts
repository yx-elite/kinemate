import type { CheckResult } from "@kinemate/schema";
import { z } from "zod";
import { cleanEnvironment } from "./environment.ts";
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
  const words = output.stderr.trim() || (output.timedOut ? "It didn't answer within 10 seconds." : "");
  throw new Error(`Claude Code didn't say if you are signed in. ${words}`.trim());
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** How a sign-in method reads on a tick. Others show as Claude Code names them. */
const SIGN_IN_NAMES: Record<string, string> = { "claude.ai": "Claude subscription" };

/** The "You are signed in" tick, for the Claude Code at `program`, and the account's email. */
export async function signedIn(program: string): Promise<{ check: CheckResult; email?: string }> {
  const status = await claudeLoginStatus(program, cleanEnvironment("claude-code", undefined));
  if (!status.loggedIn) return { check: problem("signed-in", "signed-out") };
  return { check: passed("signed-in", SIGN_IN_NAMES[status.authMethod] ?? status.authMethod), email: status.email };
}

/** The "You are signed in" tick, for the Claude Code at `program`. */
export async function signedInCheck(program: string): Promise<CheckResult> {
  return (await signedIn(program)).check;
}
