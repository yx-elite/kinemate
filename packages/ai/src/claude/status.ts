import type { CheckProblem, ProviderKind, ProviderStatus } from "@kinemate/schema";
import { KeychainError, readApiKey } from "../keychain.ts";
import { errorText, NO_SAVED_KEY, problem } from "../problems.ts";
import { claudeCodeVersion } from "./find-claude-code.ts";
import { signedIn } from "./login-status.ts";

/** Is Claude Code installed, and are you signed in (or is a key saved)? It never asks the AI anything. */
export async function claudeStatus(kind: ProviderKind): Promise<Exclude<ProviderStatus, { state: "not-chosen" }>> {
  const found = await claudeCodeVersion();
  if (!found) return { state: "problem", kind, check: problem("installed", "missing") };
  const second = await secondCheck(kind, found.program);
  if ("check" in second) return { state: "problem", kind, check: second.check };
  return { state: "ready", kind, version: found.version, ...(second.account && { account: second.account }) };
}

/** The signed-in tick, or a saved key. Gives the problem, or the account's email when all is well. */
async function secondCheck(kind: ProviderKind, program: string): Promise<{ check: CheckProblem } | { account?: string }> {
  try {
    if (kind === "claude-code") {
      const { check, email } = await signedIn(program);
      return check.ok ? { account: email } : { check };
    }
    if (await readApiKey()) return {};
    return { check: problem("key-saved", "keychain", NO_SAVED_KEY) };
  } catch (error) {
    if (error instanceof KeychainError) return { check: problem("key-saved", "keychain") };
    return { check: problem(kind === "claude-code" ? "signed-in" : "key-saved", "failed", errorText(error)) };
  }
}
