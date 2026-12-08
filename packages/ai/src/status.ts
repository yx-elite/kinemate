import type { CheckProblem, Provider, ProviderKind, ProviderStatus } from "@kinemate/schema";
import { claudeCodeVersion } from "./find-claude-code.ts";
import { KeychainError, readApiKey } from "./keychain.ts";
import { signedIn } from "./login-status.ts";
import { errorText, NO_SAVED_KEY, problem } from "./problems.ts";

const REMEMBER_MS = 60_000;
let remembered: { kind: ProviderKind; at: number; status: ProviderStatus } | undefined;

/** Called after every tick, so the next quiet status shows what the tick found. */
export function forgetQuietStatus(): void {
  remembered = undefined;
}

/**
 * The status for the AI button: is Claude Code installed, and are you signed in (or is a key
 * saved)? It never asks the AI anything, and remembers its answer for 60 s.
 */
export async function quietStatus(provider: Provider | null): Promise<ProviderStatus> {
  if (!provider) return { state: "not-chosen" };
  if (remembered?.kind === provider.kind && Date.now() - remembered.at < REMEMBER_MS) return remembered.status;
  const status = await findStatus(provider.kind);
  remembered = { kind: provider.kind, at: Date.now(), status };
  return status;
}

async function findStatus(kind: ProviderKind): Promise<ProviderStatus> {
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
