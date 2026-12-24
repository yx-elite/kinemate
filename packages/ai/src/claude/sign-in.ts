import { type ChildProcess, spawn } from "node:child_process";
import type { CheckResult, SignInEnd, SignInState } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { cleanEnvironment } from "./environment.ts";
import { findClaudeCode } from "./find-claude-code.ts";
import { CLAUDE_CODE } from "./kind.ts";
import { signedInCheck } from "./login-status.ts";
import { errorText, problem } from "../problems.ts";
import { commandFor, runProgram, stopProgram } from "@kinemate/programs";
import { forgetQuietStatus } from "../status.ts";

/** After this long, Kinemate stops waiting and ends Claude Code. */
const SIGN_IN_TIME_LIMIT_MS = 5 * 60_000;
/** How long a screen's question waits for news, so it learns quickly without asking again and again. */
export const SIGN_IN_WAIT_MS = 25_000;
/** After this long, Kinemate stops waiting for Claude Code to sign out. */
const SIGN_OUT_TIME_LIMIT_MS = 15_000;

/** A sign-in that runs: the Claude Code program, and why Kinemate stopped it, if it did. */
type Running = { state: "waiting"; child: ChildProcess; stop?: "cancelled" | "timed-out"; ended: Promise<void> };
type Done = Extract<SignInState, { state: "done" }>;

/** The one sign-in: idle, then waiting, then done. Starting again from done begins a new one. */
let current: { state: "idle" } | Running | Done = { state: "idle" };
let news = signal();

function signal() {
  let fire = () => {};
  const promise = new Promise<void>((resolve) => (fire = resolve));
  return { promise, fire };
}

/** Moves to `next`, and wakes every screen that waits for news. */
function moveTo(next: typeof current): void {
  current = next;
  news.fire();
  news = signal();
}

/** What a screen sees. The program itself stays here. */
function shown(): SignInState {
  return current.state === "waiting" ? { state: "waiting" } : current;
}

/**
 * Starts `claude auth login` in your own Claude Code. Claude Code opens your browser at Claude's
 * sign-in page and finishes on its own once you have signed in there. Kinemate never sees the
 * login, and never reads what Claude Code prints. Only one sign-in runs at a time, so starting
 * again gives the one that runs.
 */
export async function startSignIn(timeLimitMs = SIGN_IN_TIME_LIMIT_MS): Promise<SignInState> {
  if (current.state !== "waiting") await begin(timeLimitMs);
  return shown();
}

/** The sign-in as it is now. While it waits, this waits up to `waitMs` for something to change. */
export async function signInState(waitMs = 0): Promise<SignInState> {
  if (current.state === "waiting" && waitMs > 0) await newsOrTimeout(waitMs);
  return shown();
}

/** Stops the sign-in that runs, and waits until Claude Code has ended. */
export async function cancelSignIn(): Promise<SignInState> {
  if (current.state === "waiting") await stop(current, "cancelled");
  return shown();
}

/**
 * Runs `claude auth logout` in your own Claude Code, and gives a fresh "You are signed in" tick.
 * This signs Claude Code out on the whole computer, because Kinemate uses your own Claude Code
 * login. What Claude Code prints is never logged.
 */
export async function signOut(timeLimitMs = SIGN_OUT_TIME_LIMIT_MS): Promise<CheckResult> {
  const program = await findClaudeCode();
  if (!program) return problem("signed-in", "missing");
  if (current.state === "waiting") await stop(current, "cancelled");
  const env = cleanEnvironment("claude-code", undefined);
  const output = await runProgram(program, ["auth", "logout"], { env, timeoutMs: timeLimitMs }).catch((error: unknown) => errorText(error));
  forgetQuietStatus();
  if (typeof output === "string") return problem("signed-in", "failed", output);
  if (output.timedOut) return problem("signed-in", "failed", t("ai.problems.notSignedOutWithin", { program: CLAUDE_CODE, seconds: Math.round(timeLimitMs / 1000) }));
  if (output.code !== 0) return problem("signed-in", "failed", lastLine(output.stderr) ?? t("ai.problems.notSignedOut", { program: CLAUDE_CODE }));
  return freshCheck(program);
}

async function begin(timeLimitMs: number): Promise<void> {
  const program = await findClaudeCode();
  // Another start may have begun while this one looked for Claude Code.
  if (shown().state === "waiting") return;
  if (!program) return moveTo({ state: "done", ended: "failed", message: null, check: problem("signed-in", "missing") });

  const command = commandFor(program, ["auth", "login", "--claudeai"]);
  // No shell, and nothing to type: Claude Code takes the sign-in from the browser. What it prints
  // is never read: its backup link leads to a sign-in that wants a code typed back into it.
  // A cast, because Next.js makes NODE_ENV a required name in every environment's type.
  const env = cleanEnvironment("claude-code", undefined) as NodeJS.ProcessEnv;
  const child = spawn(command.file, command.args, { env, stdio: ["ignore", "ignore", "pipe"], windowsHide: true });

  // Its errors stay here, never logged, for the message when it fails.
  let errors = "";
  let ended = () => {};
  const run: Running = { state: "waiting", child, ended: new Promise((resolve) => (ended = resolve)) };
  child.stderr.setEncoding("utf8").on("data", (text: string) => (errors = (errors + text).slice(-2000)));

  const timer = setTimeout(() => void stop(run, "timed-out"), timeLimitMs);
  let finishing = false;
  const finish = async (code: number | null) => {
    if (finishing) return;
    finishing = true;
    clearTimeout(timer);
    const check = await freshCheck(program);
    forgetQuietStatus();
    moveTo(endOf(run.stop, code, check, errors));
    ended();
  };
  child.on("error", () => void finish(null));
  child.on("close", (code) => void finish(code));
  moveTo(run);
}

async function stop(run: Running, reason: "cancelled" | "timed-out"): Promise<void> {
  run.stop ??= reason;
  await stopProgram(run.child);
  await run.ended;
}

function newsOrTimeout(waitMs: number): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<void>((resolve) => (timer = setTimeout(resolve, waitMs)));
  return Promise.race([news.promise, timeout]).finally(() => clearTimeout(timer));
}

async function freshCheck(program: string): Promise<CheckResult> {
  try {
    return await signedInCheck(program);
  } catch (error) {
    return problem("signed-in", "failed", errorText(error));
  }
}

/** How it ended. A sign-in Kinemate stopped says why. Otherwise the fresh check decides. */
function endOf(stop: Running["stop"], code: number | null, check: CheckResult, errors: string): Done {
  const done = (ended: SignInEnd, message: string | null = null): Done => ({ state: "done", ended, message, check });
  if (stop) return done(stop);
  if (check.ok) return done("signed-in");
  if (code === 0) return done("failed", t("ai.problems.stillSignedOut", { program: CLAUDE_CODE }));
  return done("failed", lastLine(errors) ?? t("ai.problems.stoppedBeforeSignIn", { program: CLAUDE_CODE }));
}

/** Claude Code's own short message: its last line of errors. */
function lastLine(errors: string): string | null {
  const lines = errors.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  return lines.at(-1)?.slice(0, 200) ?? null;
}
