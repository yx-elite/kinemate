import type { CheckResult } from "@kinemate/schema";
import { readSecret, type Secret, saveSecret } from "./keychain.ts";
import { problem } from "./problems.ts";

/** The key a tick uses: the one typed on the screen, else the saved one, else none. */
export async function typedOrSaved(secret: Secret | undefined, typed: string | undefined): Promise<string | undefined> {
  if (typed) return typed;
  return secret ? ((await readSecret(secret).catch(() => null)) ?? undefined) : undefined;
}

/**
 * The test question's tick for a key typed on the screen: once the key answered, it is saved in the
 * keychain and read back to be sure. A key that failed is never saved. The key itself is never in
 * the tick's words.
 */
export async function keepKeyThatWorked(secret: Secret | undefined, typed: string | undefined, result: CheckResult): Promise<CheckResult> {
  if (!result.ok || !typed || !secret) return result;
  await saveSecret(secret, typed);
  if ((await readSecret(secret)) !== typed) return problem(result.step, "keychain");
  return { ...result, detail: `${result.detail} · Key saved in your keychain` };
}
