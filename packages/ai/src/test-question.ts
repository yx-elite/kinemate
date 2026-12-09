import { type ChildProcess, spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { type Options, query, type SDKMessage, type SpawnOptions } from "@anthropic-ai/claude-agent-sdk";
import type { ProviderKind } from "@kinemate/schema";
import { cleanEnvironment } from "./environment.ts";
import { errorText } from "./problems.ts";
import { readTestQuestion, type TestOutcome } from "./read-errors.ts";
import { stopProgram } from "@kinemate/programs";

export const TEST_QUESTION = "Reply with the single word: ready.";
const TEST_QUESTION_TIME_LIMIT_MS = 30_000;

/**
 * Settings that shut Claude Code off from your files, tools and history. Only this question
 * runs: no settings of yours, no tools, no MCP servers, nothing saved, the cheapest model at its
 * lowest effort with no thinking, one turn, 5 cents at most.
 */
function sealedOptions(program: string, env: Record<string, string>, cwd: string, abortController: AbortController): Options {
  return {
    pathToClaudeCodeExecutable: program,
    settingSources: [],
    tools: [],
    // No skill is offered to the model. With no tools there is no Skill tool either, so none can run.
    skills: [],
    mcpServers: {},
    strictMcpConfig: true,
    persistSession: false,
    // The cheapest Claude model, with the least effort and no thinking: the answer is one word.
    model: "haiku",
    effort: "low",
    thinking: { type: "disabled" },
    maxTurns: 1,
    maxBudgetUsd: 0.05,
    cwd,
    canUseTool: async () => ({ behavior: "deny", message: "Kinemate's test question uses no tools." }),
    env,
    abortController,
  };
}

type Conversation = { messages: SDKMessage[]; stderr: string; seconds: number; timedOut: boolean };

/**
 * Asks your own Claude Code the test question in an empty temporary folder, and keeps every
 * message it sends. The folder is deleted afterwards, even when something fails.
 */
export async function holdTestConversation(
  program: string,
  mode: ProviderKind,
  apiKey?: string,
  timeLimitMs = TEST_QUESTION_TIME_LIMIT_MS,
): Promise<Conversation> {
  const env = cleanEnvironment(mode, apiKey);
  const folder = await mkdtemp(path.join(os.tmpdir(), "kinemate-test-question-"));
  const abort = new AbortController();
  const started = performance.now();
  const conversation: Conversation = { messages: [], stderr: "", seconds: 0, timedOut: false };

  // Kinemate starts Claude Code itself, so it can stop it at once. Left to the SDK, a stop on
  // Windows waits 5 more seconds before the program is ended.
  let child: ChildProcess | undefined;
  const spawnClaudeCodeProcess = ({ command, args, cwd, env }: SpawnOptions) => {
    // A cast, because Next.js makes NODE_ENV a required name in every environment's type.
    const claude = spawn(command, args, { cwd, env: env as NodeJS.ProcessEnv, stdio: "pipe", windowsHide: true });
    claude.stderr.on("data", (text: Buffer) => (conversation.stderr += text.toString()));
    child = claude;
    return claude;
  };
  const timer = setTimeout(() => {
    conversation.timedOut = true;
    abort.abort();
    child?.kill();
  }, timeLimitMs);

  try {
    const options = { ...sealedOptions(program, env, folder, abort), spawnClaudeCodeProcess };
    for await (const message of query({ prompt: TEST_QUESTION, options })) conversation.messages.push(message);
  } catch (error) {
    if (!conversation.timedOut) conversation.stderr += `\n${errorText(error)}`;
  } finally {
    clearTimeout(timer);
    conversation.seconds = (performance.now() - started) / 1000;
    // Windows can't delete a folder while a program still runs in it.
    await stopProgram(child);
    await rm(folder, { recursive: true, force: true });
  }
  return conversation;
}

/** Asks the test question and says if Claude Code answered, how fast, and what it cost. */
export async function askTestQuestion(
  program: string,
  mode: ProviderKind,
  apiKey?: string,
  timeLimitMs = TEST_QUESTION_TIME_LIMIT_MS,
): Promise<TestOutcome & { seconds: number }> {
  const conversation = await holdTestConversation(program, mode, apiKey, timeLimitMs);
  if (conversation.timedOut) {
    const message = `Claude Code didn't answer within ${Math.round(timeLimitMs / 1000)} seconds.`;
    return { ok: false, problem: "failed", message, seconds: conversation.seconds };
  }
  return { ...readTestQuestion(conversation.messages, mode, conversation.stderr), seconds: conversation.seconds };
}
