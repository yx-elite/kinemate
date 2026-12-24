import type { SDKAssistantMessageError, SDKMessage, SDKResultMessage } from "@anthropic-ai/claude-agent-sdk";
import type { ProblemKind } from "@kinemate/schema";
import { dateText, t } from "@kinemate/words";
import { CLAUDE_CODE, type ClaudeKind } from "./kind.ts";

export type TestOutcome = { ok: true; answer: string; costUsd: number } | { ok: false; problem: ProblemKind; message?: string };

/** The SDK's typed errors that mean something a person can fix. Every other error is `failed`. */
const ERROR_PROBLEMS: Partial<Record<SDKAssistantMessageError, Record<ClaudeKind, ProblemKind>>> = {
  authentication_failed: { "claude-code": "signed-out", "api-key": "key-rejected" },
  billing_error: { "claude-code": "billing", "api-key": "billing" },
  rate_limit: { "claude-code": "usage-limit", "api-key": "usage-limit" },
};

/** Claude Code's words when a model needs a newer Claude Code. */
const TOO_OLD = /does not support this model; version (\S+) or newer is required/i;

/**
 * Reads everything Claude Code sent for the test question, and says if it answered.
 * `stderr` is any text it printed outside the messages.
 */
export function readTestQuestion(messages: readonly SDKMessage[], mode: ClaudeKind, stderr = ""): TestOutcome {
  const tooOld = [...messages.map(wordsOf), stderr].join("\n").match(TOO_OLD);
  if (tooOld) return { ok: false, problem: "too-old", message: t("ai.problems.update", { program: CLAUDE_CODE, version: tooOld[1]! }) };

  let found: ProblemKind | undefined;
  let resetsAt: number | undefined;
  let result: SDKResultMessage | undefined;
  for (const message of messages) {
    if (message.type === "rate_limit_event" && message.rate_limit_info.status === "rejected") {
      found ??= "usage-limit";
      resetsAt ??= message.rate_limit_info.resetsAt;
    }
    if (message.type === "assistant" && message.error) found ??= ERROR_PROBLEMS[message.error]?.[mode];
    if (message.type === "result") result = message;
  }

  if (found === "usage-limit") return { ok: false, problem: found, message: resetMessage(resetsAt) };
  if (found) return { ok: false, problem: found };
  if (result?.subtype === "success" && !result.is_error) {
    return { ok: true, answer: result.result.trim(), costUsd: result.total_cost_usd };
  }
  const words = (result ? wordsOf(result) : "") || stderr.trim() || t("ai.problems.stoppedWithoutAnswer", { program: CLAUDE_CODE });
  return { ok: false, problem: "failed", message: words };
}

/** The text a message carries: an assistant's words, or a result's answer or errors. */
function wordsOf(message: SDKMessage): string {
  if (message.type === "assistant") {
    return message.message.content.flatMap((block) => (block.type === "text" ? [block.text] : [])).join(" ");
  }
  if (message.type === "result") return message.subtype === "success" ? message.result : message.errors.join(" ");
  return "";
}

/**
 * Says when the usage limit resets, if Claude Code said. `resetsAt` is in seconds since 1970.
 * The time shows in this computer's own clock, the way its reader writes it.
 */
function resetMessage(resetsAt: number | undefined): string | undefined {
  if (resetsAt === undefined) return undefined;
  const at = new Date(resetsAt * 1000);
  const today = at.toDateString() === new Date().toDateString();
  const time = dateText(at, { weekday: today ? undefined : "long", hour: "numeric", minute: "2-digit" });
  return `${t("ai.problems.usageLimit", { program: "Claude" })} ${today ? t("ai.problems.resetsAt", { time }) : t("ai.problems.resetsOn", { time })}`;
}
