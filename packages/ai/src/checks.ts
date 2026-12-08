import { createHash } from "node:crypto";
import type { CheckResult, CheckStep, ProviderKind } from "@kinemate/schema";
import { claudeCodeVersion, findClaudeCode } from "./find-claude-code.ts";
import { KeychainError, readApiKey, saveApiKey } from "./keychain.ts";
import { signedInCheck } from "./login-status.ts";
import { errorText, NO_SAVED_KEY, passed, problem } from "./problems.ts";
import { forgetQuietStatus } from "./status.ts";
import { askTestQuestion } from "./test-question.ts";

/**
 * What a tick needs. `apiKey` is the key typed on the screen, for API key mode only. Left out,
 * the ticks use the key saved in the keychain, so "Test again" works without typing it again.
 */
export type CheckInput = { mode: ProviderKind; apiKey?: string };

/** Runs one tick. It never throws: anything unexpected comes back as a `failed` tick. */
export async function runCheck(step: CheckStep, input: CheckInput): Promise<CheckResult> {
  forgetQuietStatus();
  try {
    return await CHECKS[step](input);
  } catch (error) {
    if (error instanceof KeychainError) return problem(step, "keychain");
    return problem(step, "failed", errorText(error));
  }
}

const CHECKS: Record<CheckStep, (input: CheckInput) => Promise<CheckResult>> = {
  async installed() {
    const found = await claudeCodeVersion();
    return found ? passed("installed", `Claude Code ${found.version}`) : problem("installed", "missing");
  },

  async "signed-in"() {
    const program = await findClaudeCode();
    return program ? signedInCheck(program) : problem("signed-in", "missing");
  },

  async "test-question"() {
    return testQuestionTick("test-question", "claude-code");
  },

  async "key-works"(input) {
    keyThatWorked = undefined;
    const apiKey = await typedOrSavedKey(input);
    if (apiKey === null) return problem("key-works", "keychain", NO_SAVED_KEY);
    if (!apiKey.startsWith("sk-ant-")) {
      return problem("key-works", "key-rejected", "This isn't an Anthropic API key. It starts with sk-ant-.");
    }
    const result = await testQuestionTick("key-works", "api-key", apiKey);
    if (result.ok) keyThatWorked = fingerprint(apiKey);
    return result;
  },

  async "key-saved"(input) {
    // A key is saved only right after it answered the test question, so a bad key is never kept.
    const apiKey = await typedOrSavedKey(input);
    if (!apiKey || fingerprint(apiKey) !== keyThatWorked) {
      return problem("key-saved", "failed", "Test the key before Kinemate saves it.");
    }
    await saveApiKey(apiKey);
    if ((await readApiKey()) !== apiKey) return problem("key-saved", "keychain");
    return passed("key-saved", "Saved in your keychain");
  },
};

async function typedOrSavedKey({ apiKey }: CheckInput): Promise<string | null> {
  return apiKey ?? (await readApiKey());
}

/** A fingerprint of the key that just answered the test question. The key itself isn't kept. */
let keyThatWorked: string | undefined;

function fingerprint(key: string): string {
  return createHash("sha256").update(key).digest("hex");
}

async function testQuestionTick(step: CheckStep, mode: ProviderKind, apiKey?: string): Promise<CheckResult> {
  const program = await findClaudeCode();
  if (!program) return problem(step, "missing");
  const outcome = await askTestQuestion(program, mode, apiKey);
  if (!outcome.ok) return problem(step, outcome.problem, outcome.message);
  return passed(step, `Answered in ${outcome.seconds.toFixed(1)} s · US $${outcome.costUsd.toFixed(4)}`);
}
