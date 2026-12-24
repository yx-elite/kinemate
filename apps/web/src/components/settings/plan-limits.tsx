import type { SeenLimit } from "@kinemate/schema";
import { dateText, numberText, t } from "@kinemate/words";
import { cn } from "cn";
import { motion, useReducedMotion } from "motion/react";
import { FLUID } from "@/components/reveal";

/** The plan limits Claude Code names, in plain words. A limit of one model only is `seven_day:<model>`. */
const WINDOWS: Record<string, () => string> = {
  five_hour: () => t("settings.ai.planLimits.fiveHour"),
  seven_day: () => t("settings.ai.planLimits.weekly"),
  seven_day_opus: () => t("settings.ai.planLimits.weeklyOfShort", { model: "Opus" }),
  seven_day_sonnet: () => t("settings.ai.planLimits.weeklyOfShort", { model: "Sonnet" }),
};

/** A limit's name: "Weekly, Fable" for one model, and "Weekly, all models" beside one. In the side panel, shorter. */
function limitName(window: string, { small = false, scoped = false } = {}): string {
  const model = /^seven_day:(.+)$/.exec(window)?.[1];
  if (model) return t(small ? "settings.ai.planLimits.weeklyOfShort" : "settings.ai.planLimits.weeklyOf", { model });
  if (window === "seven_day" && scoped && !small) return t("settings.ai.planLimits.weeklyAll");
  const name = WINDOWS[window]?.() ?? window.replaceAll("_", " ");
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/** A name the program gave, shorter for the side panel: "Gemini Models · Weekly" becomes "Gemini · Weekly". */
const shortName = (name: string) => name.replace(/ models(?= · )/i, "");

const TIME = { hour: "numeric", minute: "2-digit" } as const;
const DAY_AND_TIME = { month: "short", day: "numeric", ...TIME } as const;
const WEEKDAY_AND_TIME = { weekday: "short", ...TIME } as const;
const WEEK_MS = 7 * 24 * 60 * 60_000;

/** A time as Kinemate shows it: the time alone today, with the day on another day. */
export function timeText(at: string | Date, now = new Date()): string {
  const time = new Date(at);
  return dateText(time, time.toDateString() === now.toDateString() ? TIME : DAY_AND_TIME);
}

/** How much of a limit is used, in whole percent. One that reset since Kinemate saw it shows 0, as nothing used it since. */
export function usedNow({ used, resetsAt }: SeenLimit, now = new Date()): number {
  return isReset(resetsAt, now) ? 0 : Math.min(100, Math.round(used * 100));
}
const isReset = (at: string | null, now: Date) => at !== null && new Date(at) <= now;

/** A limit's name in the side panel, as short as it can be. */
export const shownName = ({ name, window }: SeenLimit): string => (name ? shortName(name) : limitName(window, { small: true }));

/** When a limit resets: the time today, else the weekday and time within a week. */
function resetText(at: string, now: Date): string {
  const time = new Date(at);
  if (time.toDateString() === now.toDateString()) return dateText(time, TIME);
  if (time.getTime() - now.getTime() < WEEK_MS) return dateText(time, WEEKDAY_AND_TIME);
  return dateText(time, DAY_AND_TIME);
}

/** A limit's fill by how much is left: green while under half is used, yellow from half, red from 80%. */
function fillOf(used: number): string {
  if (used >= 80) return "bg-bad-dot";
  return used >= 50 ? "bg-busy-dot" : "bg-ok-dot";
}

/** The part of a full-width bar that shows `used` percent. */
const cut = (used: number) => ({ clipPath: `inset(0 ${100 - used}% 0 0 round 9999px)` });

/**
 * Each window of your plan's limit: its name, as the program gives it or from its window, when it resets, how much is used and a thin bar
 * whose colour says how much is left.
 * Small in the side panel, larger in Settings. With `grow`, each bar fills from empty as it first shows. A bar whose value
 * changes later eases to it.
 */
export function PlanLimits({ limits, now = new Date(), small = false, grow = false }: { limits: readonly SeenLimit[]; now?: Date; small?: boolean; grow?: boolean }) {
  const reduce = useReducedMotion();
  const scoped = limits.some((limit) => limit.window.startsWith("seven_day:"));
  return (
    <ul aria-label={t("settings.ai.planLimits.name")} className={cn("flex flex-col", small ? "gap-2.5" : "gap-3.5")}>
      {limits.map((limit) => {
        const used = usedNow(limit, now);
        const name = small ? shownName(limit) : (limit.name ?? limitName(limit.window, { scoped }));
        return (
          <li key={limit.window} className="flex flex-col gap-1.5">
            <div className={cn("flex items-baseline justify-between gap-3", small ? "text-xs" : "text-sm")}>
              <span className="min-w-0 truncate">
                {name}
                {limit.resetsAt && !isReset(limit.resetsAt, now) && (
                  <span className="text-muted-foreground">
                    {" · "}
                    {small ? resetText(limit.resetsAt, now) : t("settings.ai.planLimits.resets", { time: resetText(limit.resetsAt, now) })}
                  </span>
                )}
              </span>
              <span className="shrink-0 tabular-nums">{numberText(used / 100, 0, { style: "percent" })}</span>
            </div>
            <div role="meter" aria-label={name} aria-valuemin={0} aria-valuemax={100} aria-valuenow={used} className={cn("meter w-full overflow-hidden bg-muted", small ? "h-1" : "h-1.5")}>
              {/* Cut, not sized, so the bar moves on the graphics chip and keeps its round end. */}
              <motion.div
                className={cn("meter h-full", fillOf(used))}
                initial={grow && !reduce ? cut(0) : false}
                animate={cut(used)}
                transition={reduce ? { duration: 0 } : { ...FLUID, duration: 0.45 }}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
