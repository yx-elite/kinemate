import { readFile, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { runProgram } from "@kinemate/programs";
import type { PlanUsage, SeenLimit } from "@kinemate/schema";
import { z } from "zod";
import { olderThan, versionIn } from "./find-program.ts";

/** The first agy with its own `usage` command. Older ones answer the `/usage` command of a one-off prompt. */
const USAGE_COMMAND_SINCE = "1.5.22";

/** One limit in agy's usage answer, such as the 5-hour limit of the Gemini models. Only the fields Kinemate reads. */
const Bucket = z.object({
  id: z.string().min(1),
  window: z.string().min(1),
  remaining_fraction: z.number().min(0).max(1),
  reset_time: z.iso.datetime({ offset: true }).nullish(),
});

/** agy's usage answer: groups of models, each sharing its limits. */
const UsageAnswer = z.object({
  status: z.literal("SUCCESS"),
  command: z.object({ data: z.object({ groups: z.array(z.object({ name: z.string().min(1), buckets: z.array(Bucket) })) }) }),
});

/** The windows agy names, in plain words. Another one shows as agy names it. */
const WINDOWS: Record<string, string> = { "5h": "5-hour", weekly: "Weekly" };

/**
 * The one field Kinemate reads from agy's sign-in file: the email of the Google account. The file
 * also holds agy's tokens; they are never read into a field, kept or shown.
 */
const SignIn = z.object({ id_token_email: z.email() });

/** The file agy keeps your Google sign-in in, in your home folder. Not there on a Gemini API key. */
export const SIGN_IN_FILE = path.join(".gemini", "antigravity-cli", "antigravity-oauth-token");

/** A sign-in file bigger than this isn't agy's. */
const SIGN_IN_MAX_BYTES = 64 * 1024;

/** What reads agy's sign-in file: its words, or null when it isn't there. A stand-in in tests. */
export type ReadSignIn = () => Promise<string | null>;

/** Reads agy's sign-in file from your home folder, or null when it is missing, too big or can't be read. Its size is looked at first, so a big file is never read. */
export const readSignInFile: ReadSignIn = async () => {
  const file = path.join(os.homedir(), SIGN_IN_FILE);
  const size = await stat(file).then(({ size }) => size, () => null);
  if (size === null || size > SIGN_IN_MAX_BYTES) return null;
  return readFile(file, "utf8").catch(() => null);
};

/** The Google account's email in agy's sign-in file, or undefined when the file names none Kinemate can read. */
export function antigravityEmail(signIn: string | null): string | undefined {
  if (signIn === null) return undefined;
  let json: unknown;
  try {
    json = JSON.parse(signIn);
  } catch {
    return undefined;
  }
  const parsed = SignIn.safeParse(json);
  return parsed.success ? parsed.data.id_token_email : undefined;
}

/** What runs the program: `runProgram`, or a stand-in in tests. */
export type RunUsage = typeof runProgram;

/** The arguments that ask this version of agy for its usage, without asking the AI anything. */
export function usageArgs(version: string): string[] {
  return olderThan(version, USAGE_COMMAND_SINCE) ? ["-p", "/usage", "--output-format", "json", "--print-timeout", "20s"] : ["usage", "--output-format", "json"];
}

/**
 * Every limit in agy's usage answer, or null when the answer isn't one. Each is named by its group
 * of models and its window, such as "Gemini Models · 5-hour". A reset time of 1970 means the window
 * hasn't started: nothing used it yet.
 */
export function antigravityLimits(output: string, now = new Date()): SeenLimit[] | null {
  let json: unknown;
  try {
    json = JSON.parse(output);
  } catch {
    return null;
  }
  const answer = UsageAnswer.safeParse(json);
  if (!answer.success) return null;
  // The shorter window first in each group, as the other AIs list theirs: 5-hour, then weekly.
  const order = (window: string) => (window === "5h" ? 0 : window === "weekly" ? 1 : 2);
  return answer.data.command.data.groups.flatMap((group) =>
    [...group.buckets].sort((a, b) => order(a.window) - order(b.window)).map((bucket) => {
      const resets = bucket.reset_time ? new Date(bucket.reset_time) : null;
      const used = Math.round((1 - bucket.remaining_fraction) * 1000) / 1000;
      return {
        window: bucket.id,
        name: `${group.name} · ${WINDOWS[bucket.window] ?? bucket.window}`,
        used,
        resetsAt: resets && resets.getTime() > 0 ? resets.toISOString() : null,
        status: used >= 1 ? "rejected" : "allowed",
        seenAt: now.toISOString(),
      } satisfies SeenLimit;
    }),
  );
}

/**
 * Your Antigravity plan's limits, read from agy without asking the AI anything, and the Google
 * account's email from agy's sign-in file. Null when agy runs on a Gemini API key, which has no
 * plan, or when agy gives no answer Kinemate can read. agy never says the plan's name; with no email
 * in its sign-in file the plan has none.
 */
export async function readAntigravityPlan(
  program: string,
  env: Record<string, string | undefined>,
  now = new Date(),
  run: RunUsage = runProgram,
  readSignIn: ReadSignIn = readSignInFile,
): Promise<PlanUsage | null> {
  if (env.GEMINI_API_KEY) return null;
  const said = await run(program, ["--version"], { env, timeoutMs: 10_000 }).catch(() => null);
  const version = said?.code === 0 ? versionIn(`${said.stdout}\n${said.stderr}`) : undefined;
  if (!version) return null;
  const output = await run(program, usageArgs(version), { env, timeoutMs: 30_000 }).catch(() => null);
  const limits = output && output.code === 0 && !output.timedOut ? antigravityLimits(output.stdout, now) : null;
  if (!limits) return null;
  const email = antigravityEmail(await readSignIn().catch(() => null));
  return { plan: null, ...(email && { email }), limits, extraUsage: null };
}
