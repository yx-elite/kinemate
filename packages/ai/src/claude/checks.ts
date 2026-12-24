import { createHash } from "node:crypto";
import type { CheckResult, CheckStep } from "@kinemate/schema";
import { t } from "@kinemate/words";
import type { ClaudeKind } from "./kind.ts";
import { readApiKey, saveApiKey } from "../keychain.ts";
import { answeredWords, secondsWords } from "../prices.ts";
import { passed, problem } from "../problems.ts";
import { claudeRunsOnWords, yourGateway } from "./environment.ts";
import { claudeCodeVersion, findClaudeCode } from "./find-claude-code.ts";
import { signedInCheck } from "./login-status.ts";
import { askTestQuestion } from "./test-question.ts";

/**
 * What a tick needs. `apiKey` is the key typed on the screen, for API key mode only. Left out,
 * the ticks use the key saved in the keychain, so "Test again" works without typing it again.
 */
type CheckInput = { mode: ClaudeKind; apiKey?: string };

/** Claude Code's ticks, for both ways of running it. Each may throw: `runCheck` turns that into a failed tick. */
export const CLAUDE_CHECKS: Record<CheckStep, (input: CheckInput) => Promise<CheckResult>> = {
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
    if (apiKey === null) return problem("key-works", "keychain", t("ai.problems.noSavedKey"));
    if (!apiKey.startsWith("sk-ant-")) {
      return problem("key-works", "key-rejected", t("ai.problems.notAnthropicKey"));
    }
    const result = await testQuestionTick("key-works", "api-key", apiKey);
    if (result.ok) keyThatWorked = fingerprint(apiKey);
    return result;
  },

  async "key-saved"(input) {
    // A key is saved only right after it answered the test question, so a bad key is never kept.
    const apiKey = await typedOrSavedKey(input);
    if (!apiKey || fingerprint(apiKey) !== keyThatWorked) {
      return problem("key-saved", "failed", t("ai.problems.testKeyFirst"));
    }
    await saveApiKey(apiKey);
    if ((await readApiKey()) !== apiKey) return problem("key-saved", "keychain");
    return passed("key-saved", t("ai.passed.keySaved"));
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

async function testQuestionTick(step: CheckStep, mode: ClaudeKind, apiKey?: string): Promise<CheckResult> {
  const program = await findClaudeCode();
  if (!program) return problem(step, "missing");
  const outcome = await askTestQuestion(program, mode, apiKey);
  if (!outcome.ok) return problem(step, outcome.problem, outcome.message);
  // Through another service the price is Anthropic's, and Claude's web search runs on Anthropic's servers only.
  const host = mode === "claude-code" ? yourGateway() : undefined;
  if (host) return passed(step, t("ai.passed.answeredElsewhere", { seconds: secondsWords(outcome.seconds), where: claudeRunsOnWords(host) }));
  return passed(step, answeredWords(outcome.seconds, { usd: outcome.costUsd }));
}
