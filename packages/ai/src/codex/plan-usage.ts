import type { PlanLimit, PlanUsage } from "@kinemate/schema";
import { z } from "zod";

/** One window of a ChatGPT plan's limit, as Codex gives it. Only the fields Kinemate reads. */
const Window = z.object({ usedPercent: z.number(), windowDurationMins: z.number().nullish(), resetsAt: z.number().nullish() });

/** Codex's limits of one kind (`account/rateLimits/read` and `account/rateLimits/updated`). Every field may be missing. */
export const RateLimits = z.object({
  limitId: z.string().nullish().catch(null),
  limitName: z.string().nullish().catch(null),
  primary: Window.nullish().catch(null),
  secondary: Window.nullish().catch(null),
  planType: z.string().nullish().catch(null),
  rateLimitReachedType: z.string().nullish().catch(null),
});
export type RateLimits = z.infer<typeof RateLimits>;

/** The windows Kinemate names as it names Claude's, so the screens say "5-hour" and "Weekly". */
const NAMED_WINDOWS: Record<number, string> = { 300: "five_hour", 10080: "seven_day" };
const WINDOW_WORDS: Record<string, string> = { five_hour: "5-hour", seven_day: "Weekly" };

/** ChatGPT's plans by Codex's names. Another shows as Codex names it. */
const PLAN_NAMES: Record<string, string> = {
  free: "ChatGPT Free",
  go: "ChatGPT Go",
  plus: "ChatGPT Plus",
  pro: "ChatGPT Pro",
  team: "ChatGPT Team",
  business: "ChatGPT Business",
  enterprise: "ChatGPT Enterprise",
  edu: "ChatGPT Edu",
};

/** A plan's name in words, such as "ChatGPT Plus", or null when Codex doesn't know it. */
export function planName(planType: string | null | undefined): string | null {
  if (!planType || planType === "unknown") return null;
  return PLAN_NAMES[planType] ?? `ChatGPT ${planType.replace(/_/g, " ")}`;
}

/** The length of a window in words, such as "2-hour", for a window Kinemate has no name of its own for. */
function lengthWords(minutes: number): string {
  if (minutes % 1440 === 0) return `${minutes / 1440}-day`;
  if (minutes % 60 === 0) return `${minutes / 60}-hour`;
  return `${minutes}-minute`;
}

/**
 * Every window of a Codex limit as Kinemate's plan limits, the short one (primary) first. A limit
 * of one model only, such as one with its own `limitName`, has the name in front of the window.
 */
export function codexLimits(limits: RateLimits): PlanLimit[] {
  const scoped = limits.limitId && limits.limitId !== "codex" ? (limits.limitName ?? limits.limitId) : undefined;
  return [limits.primary, limits.secondary].flatMap((window) => {
    if (!window) return [];
    const minutes = window.windowDurationMins ?? undefined;
    const named = minutes !== undefined ? NAMED_WINDOWS[minutes] : undefined;
    const id = named ?? (minutes !== undefined ? `codex_${minutes}m` : "codex");
    const length = named ? WINDOW_WORDS[named] : minutes !== undefined ? lengthWords(minutes) : "Limit";
    // Kinemate names its own windows on screen; any other gets Codex's length, and one model's limit the model too.
    const name = scoped ? `${scoped} · ${length}` : named ? undefined : length;
    const used = Math.max(0, Math.round(window.usedPercent * 10) / 1000);
    const resets = window.resetsAt ? new Date(window.resetsAt * 1000) : null;
    return [
      {
        window: scoped ? `${id}:${scoped}` : id,
        ...(name && { name }),
        used,
        resetsAt: resets && !Number.isNaN(resets.getTime()) ? resets.toISOString() : null,
        status: window.usedPercent >= 100 ? "rejected" : "allowed",
      } satisfies PlanLimit,
    ];
  });
}

/**
 * Your ChatGPT plan, its name and every window of its limit, from Codex's answer to
 * `account/rateLimits/read`. The limits of single models come after the plan's own.
 */
export function codexPlan(answer: unknown, email: string | undefined, now = new Date()): PlanUsage | null {
  const read = z.object({ rateLimits: RateLimits, rateLimitsByLimitId: z.record(z.string(), RateLimits.nullish()).nullish().catch(null) }).safeParse(answer);
  if (!read.success) return null;
  const { rateLimits, rateLimitsByLimitId } = read.data;
  // A limit in the map without its own id goes by its key there, so the plan's own is never counted twice.
  const others = Object.entries(rateLimitsByLimitId ?? {}).flatMap(([id, limits]) => (limits && (limits.limitId ?? id) !== (rateLimits.limitId ?? "codex") ? [{ ...limits, limitId: limits.limitId ?? id }] : []));
  const limits = [rateLimits, ...others].flatMap(codexLimits).map((limit) => ({ ...limit, seenAt: now.toISOString() }));
  return { plan: planName(rateLimits.planType), ...(email && { email }), limits, extraUsage: null };
}
