import type { SeenLimit } from "@kinemate/schema";
import { cn } from "cn";
import { StatusDot } from "@/components/status-dot";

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

const TIME = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
const DAY_AND_TIME = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const WEEKDAY_AND_TIME = new Intl.DateTimeFormat(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" });
const WEEKDAY = new Intl.DateTimeFormat(undefined, { weekday: "short" });
const WEEK_MS = 7 * 24 * 60 * 60_000;

/** A time as Kinemate shows it: the time alone today, with the day on another day. */
export function timeText(at: string | Date, now = new Date()): string {
  const time = new Date(at);
  return (time.toDateString() === now.toDateString() ? TIME : DAY_AND_TIME).format(time);
}

/** When a limit resets: the time today, else the weekday within a week, with its time unless `small`. */
function resetText(at: string, now: Date, small: boolean): string {
  const time = new Date(at);
  if (time.toDateString() === now.toDateString()) return TIME.format(time);
  if (time.getTime() - now.getTime() < WEEK_MS) return (small ? WEEKDAY : WEEKDAY_AND_TIME).format(time);
  return DAY_AND_TIME.format(time);
}

/** A limit's fill by how much is left: green while under half is used, yellow from half, red from 80%. */
function fillOf(used: number): string {
  if (used >= 80) return "bg-bad-dot";
  return used >= 50 ? "bg-busy-dot" : "bg-ok-dot";
}

/**
 * Each window of your Claude plan's limit: its name, when it resets, how much is used and a thin bar
 * whose colour says how much is left.
 * A window that reset since Kinemate saw it shows 0%, as nothing used it since. Small in the side
 * panel, larger in Settings.
 */
export function PlanLimits({ limits, now = new Date(), small = false }: { limits: readonly SeenLimit[]; now?: Date; small?: boolean }) {
  const scoped = limits.some((limit) => limit.window.startsWith("seven_day:"));
  return (
    <ul aria-label="Plan limits" className={cn("flex flex-col", small ? "gap-2.5" : "gap-3.5")}>
      {limits.map((limit) => {
        const reset = limit.resetsAt !== null && new Date(limit.resetsAt) <= now;
        const used = reset ? 0 : Math.min(100, Math.round(limit.used * 100));
        const name = limitName(limit.window, { small, scoped });
        return (
          <li key={limit.window} className="flex flex-col gap-1.5">
            <div className={cn("flex items-baseline justify-between gap-3", small ? "text-xs" : "text-sm")}>
              <span className="min-w-0 truncate">
                {name}
                {limit.resetsAt && !reset && (
                  <span className="text-muted-foreground">
                    {" · "}
                    {small ? "" : "resets "}
                    {resetText(limit.resetsAt, now, small)}
                  </span>
                )}
              </span>
              <span className="shrink-0 tabular-nums">{used}%</span>
            </div>
            <div role="meter" aria-label={name} aria-valuemin={0} aria-valuemax={100} aria-valuenow={used} className={cn("meter w-full overflow-hidden bg-muted", small ? "h-1" : "h-1.5")}>
              <div className={cn("meter h-full", fillOf(used))} style={{ width: `${used}%` }} />
            </div>
            {!reset && limit.status === "rejected" && <StatusDot state="bad">Reached. Runs wait until it resets.</StatusDot>}
            {!reset && limit.status === "allowed_warning" && <StatusDot state="busy">Close to the limit</StatusDot>}
          </li>
        );
      })}
    </ul>
  );
}
