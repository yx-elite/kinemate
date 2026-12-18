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
  return answer.data.command.data.groups.flatMap((group) =>
    group.buckets.map((bucket) => {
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
 * Your Antigravity plan's limits, read from agy without asking the AI anything. Null when agy runs
 * on a Gemini API key, which has no plan, or when agy gives no answer Kinemate can read. agy never
 * says the plan's name or the account.
 */
export async function readAntigravityPlan(program: string, env: Record<string, string | undefined>, now = new Date(), run: RunUsage = runProgram): Promise<PlanUsage | null> {
  if (env.GEMINI_API_KEY) return null;
  const said = await run(program, ["--version"], { env, timeoutMs: 10_000 }).catch(() => null);
  const version = said?.code === 0 ? versionIn(`${said.stdout}\n${said.stderr}`) : undefined;
  if (!version) return null;
  const output = await run(program, usageArgs(version), { env, timeoutMs: 30_000 }).catch(() => null);
  const limits = output && output.code === 0 && !output.timedOut ? antigravityLimits(output.stdout, now) : null;
  return limits ? { plan: null, limits, extraUsage: null } : null;
}
