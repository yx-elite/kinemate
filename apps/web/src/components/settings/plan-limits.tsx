import type { SeenLimit } from "@kinemate/schema";
import { cn } from "cn";
import { StatusDot } from "@/components/status-dot";

/** The plan limits Claude Code names, in plain words. Another one shows its own name. */
const WINDOWS: Record<string, string> = {
  five_hour: "5-hour limit",
  seven_day: "Weekly limit",
  seven_day_opus: "Weekly Opus limit",
  seven_day_sonnet: "Weekly Sonnet limit",
};

const TIME = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
const DAY_AND_TIME = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/** A time as Kinemate shows it: the time alone today, with the day on another day. */
export function timeText(at: string | Date, now = new Date()): string {
  const time = new Date(at);
  return (time.toDateString() === now.toDateString() ? TIME : DAY_AND_TIME).format(time);
}

/**
 * Each window of your Claude plan's limit as the last run left it: its name, when it resets, how much
 * is used and a thin bar. A window that reset since then shows 0%, as nothing used it since. Small
 * in the side panel, larger in Settings.
 */
export function PlanLimits({ limits, now = new Date(), small }: { limits: readonly SeenLimit[]; now?: Date; small?: boolean }) {
  return (
    <ul aria-label="Plan limits" className={cn("flex flex-col", small ? "gap-2.5" : "gap-3.5")}>
      {limits.map((limit) => {
        const reset = limit.resetsAt !== null && new Date(limit.resetsAt) <= now;
        const used = reset ? 0 : Math.min(100, Math.round(limit.used * 100));
        const name = WINDOWS[limit.window] ?? limit.window.replaceAll("_", " ");
        return (
          <li key={limit.window} className="flex flex-col gap-1.5">
            <div className={cn("flex items-baseline justify-between gap-3", small ? "text-xs" : "text-sm")}>
              <span className="min-w-0 truncate">
                {name}
                {limit.resetsAt && !reset && <span className="text-muted-foreground"> · resets {timeText(limit.resetsAt, now)}</span>}
              </span>
              <span className="shrink-0 tabular-nums">{used}%</span>
            </div>
            <div role="meter" aria-label={name} aria-valuemin={0} aria-valuemax={100} aria-valuenow={used} className={cn("w-full bg-muted", small ? "h-1" : "h-1.5")}>
              <div className="h-full bg-foreground" style={{ width: `${used}%` }} />
            </div>
            {!reset && limit.status === "rejected" && <StatusDot state="bad">Reached. Runs wait until it resets.</StatusDot>}
            {!reset && limit.status === "allowed_warning" && <StatusDot state="busy">Close to the limit</StatusDot>}
          </li>
        );
      })}
    </ul>
  );
}
