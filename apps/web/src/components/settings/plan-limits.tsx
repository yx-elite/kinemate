import type { SeenLimit } from "@kinemate/schema";
import { cn } from "cn";
import { motion, useReducedMotion } from "motion/react";
import { FLUID } from "@/components/reveal";

/** The plan limits Claude Code names, in plain words. A limit of one model only is `seven_day:<model>`. */
const WINDOWS: Record<string, string> = {
  five_hour: "5-hour",
  seven_day: "Weekly",
  seven_day_opus: "Weekly Opus",
  seven_day_sonnet: "Weekly Sonnet",
};

/** A limit's name: "Weekly, Fable" for one model, and "Weekly, all models" beside one. In the side panel, shorter. */
export function limitName(window: string, { small = false, scoped = false } = {}): string {
  const model = /^seven_day:(.+)$/.exec(window)?.[1];
  if (model) return small ? `Weekly ${model}` : `Weekly, ${model}`;
  if (window === "seven_day" && scoped && !small) return "Weekly, all models";
  const name = WINDOWS[window] ?? window.replaceAll("_", " ");
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/** A name the program gave, shorter for the side panel: "Gemini Models · Weekly" becomes "Gemini · Weekly". */
const shortName = (name: string) => name.replace(/ models(?= · )/i, "");

const TIME = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
const DAY_AND_TIME = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const WEEKDAY_AND_TIME = new Intl.DateTimeFormat(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" });
const WEEK_MS = 7 * 24 * 60 * 60_000;

/** A time as Kinemate shows it: the time alone today, with the day on another day. */
export function timeText(at: string | Date, now = new Date()): string {
  const time = new Date(at);
  return (time.toDateString() === now.toDateString() ? TIME : DAY_AND_TIME).format(time);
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
  if (time.toDateString() === now.toDateString()) return TIME.format(time);
  if (time.getTime() - now.getTime() < WEEK_MS) return WEEKDAY_AND_TIME.format(time);
  return DAY_AND_TIME.format(time);
}

/** A limit's fill by how much is left: green while under half is used, yellow from half, red from 80%. */
function fillOf(used: number): string {
  if (used >= 80) return "bg-bad-dot";
  return used >= 50 ? "bg-busy-dot" : "bg-ok-dot";
}

/** The part of a full-width bar that shows `used` percent. */
const cut = (used: number) => `inset(0 ${100 - used}% 0 0 round 9999px)`;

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
    <ul aria-label="Plan limits" className={cn("flex flex-col", small ? "gap-2.5" : "gap-3.5")}>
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
                    {small ? " · " : " · resets "}
                    {resetText(limit.resetsAt, now)}
                  </span>
                )}
              </span>
              <span className="shrink-0 tabular-nums">{used}%</span>
            </div>
            <div role="meter" aria-label={name} aria-valuemin={0} aria-valuemax={100} aria-valuenow={used} className={cn("meter w-full overflow-hidden bg-muted", small ? "h-1" : "h-1.5")}>
              {/* Cut, not sized, so the bar moves on the graphics chip and keeps its round end. */}
              <motion.div
                className={cn("meter h-full", fillOf(used))}
                initial={grow && !reduce ? { clipPath: cut(0) } : false}
                animate={{ clipPath: cut(used) }}
                transition={reduce ? { duration: 0 } : { ...FLUID, duration: 0.45 }}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
