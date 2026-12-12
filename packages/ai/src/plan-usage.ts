import type { PlanLimit, PlanUsage } from "@kinemate/schema";
import { z } from "zod";
import { askQuietly } from "./quiet-session.ts";

/** One window of a plan's limit in Claude Code's `get_usage` answer. Only the fields Kinemate reads. */
const Window = z.object({ utilization: z.number().nullable(), utilization_precise: z.number().nullish(), resets_at: z.string().nullable() });
const Scoped = Window.extend({ display_name: z.string().min(1) });
const Limit = z.object({
  kind: z.string().min(1),
  percent: z.number().nullable(),
  percent_precise: z.number().nullish(),
  resets_at: z.string().nullable(),
  severity: z.string().nullish(),
  scope: z.object({ model: z.object({ display_name: z.string().min(1) }).nullish() }).nullish(),
});

/**
 * The part of the answer Kinemate reads. Claude Code calls the request experimental, so every field
 * may go: a missing or odd one leaves that window out instead of failing.
 */
const UsageAnswer = z.object({
  subscription_type: z.string().nullish().catch(null),
  rate_limits: z
    .object({
      five_hour: Window.nullish().catch(null),
      seven_day: Window.nullish().catch(null),
      model_scoped: z.array(Scoped).nullish().catch(null),
      limits: z.array(Limit).nullish().catch(null),
      extra_usage: z.object({ is_enabled: z.boolean() }).nullish().catch(null),
    })
    .nullish()
    .catch(null),
});

/** Claude Code's words for a plan, as it names them in `get_usage`. */
const PLAN_NAMES: Record<string, string> = { pro: "Claude Pro", max: "Claude Max", team: "Claude Team", enterprise: "Claude Enterprise" };

/** The windows by the names run events give them, so a run and a read of the plan name the same window alike. */
const WINDOW_IDS: Record<string, string> = { session: "five_hour", weekly_all: "seven_day" };

/**
 * Your Claude plan, read from your Claude Code without asking the AI anything: its name, the
 * account's email and every window of its limit. Only for a plan login: an API key has no plan.
 */
export function readPlan(program: string, now = new Date()): Promise<PlanUsage> {
  return askQuietly(program, "claude-code", undefined, async (session) => {
    const account = await session.accountInfo();
    const answer = UsageAnswer.parse(await session.usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET({ skipBehaviors: true }));
    const plan = account.subscriptionType ?? PLAN_NAMES[answer.subscription_type ?? ""] ?? null;
    return {
      plan,
      ...(account.email && { email: account.email }),
      limits: planWindows(answer.rate_limits).map((limit) => ({ ...limit, seenAt: now.toISOString() })),
      extraUsage: answer.rate_limits?.extra_usage?.is_enabled ?? null,
    };
  });
}

/**
 * Every window in a `get_usage` answer, from its `limits` list when it has one, which names each
 * window and how close it is. Older answers only have the windows by name.
 */
export function planWindows(limits: z.infer<typeof UsageAnswer>["rate_limits"]): PlanLimit[] {
  if (!limits) return [];
  if (limits.limits) {
    return limits.limits.flatMap((limit) => {
      if (limit.percent === null) return [];
      const model = limit.scope?.model?.display_name;
      const window = model ? `seven_day:${model}` : (WINDOW_IDS[limit.kind] ?? limit.kind);
      return [toLimit(window, limit.percent_precise ?? limit.percent, limit.resets_at, limit.severity)];
    });
  }
  const named: [string, z.infer<typeof Window> | null | undefined][] = [
    ["five_hour", limits.five_hour],
    ["seven_day", limits.seven_day],
    ...(limits.model_scoped ?? []).map((scoped): [string, z.infer<typeof Window>] => [`seven_day:${scoped.display_name}`, scoped]),
  ];
  return named.flatMap(([window, value]) => (value && value.utilization !== null ? [toLimit(window, value.utilization_precise ?? value.utilization, value.resets_at)] : []));
}

/** A window from its share used in percent: reached at 100%, close when Claude Code says it is no longer normal. */
function toLimit(window: string, percent: number, resetsAt: string | null, severity?: string | null): PlanLimit {
  const resets = resetsAt ? new Date(resetsAt) : null;
  return {
    window,
    // To one decimal of a percent, as Claude Code gives it, without float noise such as 0.7040000000000001.
    used: Math.max(0, Math.round(percent * 10) / 1000),
    resetsAt: resets && !Number.isNaN(resets.getTime()) ? resets.toISOString() : null,
    status: percent >= 100 ? "rejected" : severity && severity !== "normal" ? "allowed_warning" : "allowed",
  };
}
