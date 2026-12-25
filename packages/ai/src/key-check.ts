import { createHash } from "node:crypto";
import type { CheckResult, CheckStep } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { KeychainError, readSecret, type Secret, saveSecret } from "./keychain.ts";
import { passed, problem } from "./problems.ts";

/**
 * The key a tick or a run uses: the one typed on the screen, else the saved one, else none. A keychain
 * that can't be read throws a KeychainError, so a run never quietly falls back to the program's own sign-in.
 */
export async function typedOrSaved(secret: Secret | undefined, typed: string | undefined): Promise<string | undefined> {
  if (typed) return typed;
  return secret ? ((await readSecret(secret)) ?? undefined) : undefined;
}

/** Fingerprints of the typed keys that answered the test question, by keychain entry. The keys themselves aren't kept. */
const worked = new Map<Secret, Set<string>>();

export const fingerprint = (key: string) => createHash("sha256").update(key).digest("hex");

/**
 * The test question's tick for a key typed on the screen. The tick never saves the key: a test that
 * answers late must never put an older key over a newer one. Once the key answered, it is noted, so
 * the screen can save it with `saveKeyThatWorked`, only for the newest try it still shows.
 */
export function noteKeyThatWorked(secret: Secret | undefined, typed: string | undefined, result: CheckResult): CheckResult {
  if (result.ok && typed && secret) worked.set(secret, (worked.get(secret) ?? new Set()).add(fingerprint(typed)));
  return result;
}

/**
 * Saves a typed key in the keychain and reads it back to be sure, as the tick `step`. Only a key that
 * answered the test question is saved, so a bad key is never kept. The key itself is never in the
 * tick's words.
 */
export async function saveKeyThatWorked(secret: Secret, typed: string, step: CheckStep): Promise<CheckResult> {
  const known = worked.get(secret);
  if (!known?.delete(fingerprint(typed))) return problem(step, "failed", t("ai.problems.testKeyFirst"));
  try {
    await saveSecret(secret, typed);
    if ((await readSecret(secret)) !== typed) return problem(step, "keychain");
  } catch (error) {
    if (error instanceof KeychainError) return problem(step, "keychain");
    throw error;
  }
  return passed(step, t("ai.passed.keyNowSaved"));
}
