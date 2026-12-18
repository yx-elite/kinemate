import type { CheckResult, CheckStep, ProviderKind } from "@kinemate/schema";
import { KeychainError } from "./keychain.ts";
import { errorText, problem } from "./problems.ts";
import { adapterFor } from "./registry.ts";
import { forgetQuietStatus } from "./status.ts";

/**
 * Runs one tick of the way `mode` names, by its adapter. `apiKey` is the key typed on the screen,
 * for a way that takes one. It never throws: anything unexpected comes back as a `failed` tick.
 */
export async function runCheck(step: CheckStep, { mode, apiKey }: { mode: ProviderKind; apiKey?: string }): Promise<CheckResult> {
  forgetQuietStatus();
  try {
    return await adapterFor(mode).check(step, { apiKey });
  } catch (error) {
    if (error instanceof KeychainError) return problem(step, "keychain");
    return problem(step, "failed", errorText(error));
  }
}
