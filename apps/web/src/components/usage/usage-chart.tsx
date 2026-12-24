"use client";

import type { UsageBucket, UsageRange } from "@kinemate/schema";
import { dateText, numberText, t } from "@kinemate/words";
import { cn } from "cn";
import type { Choice } from "@/components/segmented";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { countText, dollars, totalUsdText } from "@/lib/run-text";

export type Metric = "runs" | "usd" | "tokens";

/** What the chart counts. */
export const metrics = (): readonly Choice<Metric>[] => (["runs", "usd", "tokens"] as const).map((value) => ({ value, label: t(`usage.chart.metrics.${value}`) }));

/** A bucket's value as the chart counts it, in words, such as "3 runs", "$1.20" or "Cost unknown". */
function valueText(metric: Metric, bucket: UsageBucket): string {
  const value = bucket[metric];
  if (metric === "usd") return totalUsdText({ runs: bucket.runs, usd: value, estimated: bucket.usdExact ? 0 : 1, unpriced: bucket.unpriced });
  if (metric === "tokens") return t("counts.tokens", { count: value, tokens: countText(value) });
  return t("counts.runs", { count: value });
}

/** A day's or month's start, `YYYY-MM-DD` by this computer's clock, as a date. */
const dateOf = (start: string) => {
  const [year, month, day] = start.split("-").map(Number);
  return new Date(year, month - 1, day);
};

const DAY = { weekday: "short", month: "short", day: "numeric" } as const;
const MONTH = { month: "long", year: "numeric" } as const;
const MONTH_SHORT = { month: "short" } as const;
const WEEKDAY = { weekday: "short" } as const;
const DAY_NUMBER = { day: "numeric" } as const;

/** What a mark says when you point at it: when, and all three counts. */
function tip(bucket: UsageBucket, monthly: boolean): string {
  const when = dateText(dateOf(bucket.start), monthly ? MONTH : DAY);
  if (bucket.runs === 0) return `${when} · ${t("usage.chart.noRuns")}`;
  return `${when} · ${valueText("runs", bucket)} · ${valueText("usd", bucket)} · ${valueText("tokens", bucket)}`;
}

/**
 * The runs of the stretch over time: 30 days as a calendar of rounded squares, darker for more, and
 * 7 days or 12 months as bars. One series, in the text colour. Each mark tells its numbers when you
 * point at it, and the runs table below is the same data as a list.
 */
export function UsageChart({ range, buckets, metric }: { range: UsageRange; buckets: readonly UsageBucket[]; metric: Metric }) {
  const max = Math.max(0, ...buckets.map((bucket) => bucket[metric]));
  return range === "30d" ? <Calendar buckets={buckets} metric={metric} max={max} /> : <Bars buckets={buckets} metric={metric} max={max} monthly={range === "12m"} />;
}

/** The fills of a square, from none to the most. Quarters of the stretch's busiest day. */
const LEVELS = ["bg-foreground/[0.06]", "bg-foreground/20", "bg-foreground/40", "bg-foreground/65", "bg-foreground/90"];

function level(value: number, max: number): number {
  return value <= 0 || max <= 0 ? 0 : Math.min(4, Math.ceil((value / max) * 4));
}

/** 30 days as a calendar, a week to a row from Monday, with the busiest day and the legend beside it. */
function Calendar({ buckets, metric, max }: { buckets: readonly UsageBucket[]; metric: Metric; max: number }) {
  // getDay() is 0 on Sunday, and a week starts on Monday.
  const before = (dateOf(buckets[0].start).getDay() + 6) % 7;
  const weekdays = Array.from({ length: 7 }, (_, day) => dateText(new Date(2026, 0, 5 + day), WEEKDAY));
  const busiest = buckets.reduce((best, bucket) => (bucket[metric] > best[metric] ? bucket : best), buckets[0]);
  const active = buckets.filter((bucket) => bucket.runs > 0).length;
  return (
    <div className="flex flex-wrap items-start gap-x-10 gap-y-5">
      <div role="grid" aria-label={t("usage.chart.byDay")} className="grid grid-cols-7 gap-1.5">
        {weekdays.map((day) => (
          <span key={day} className="pb-1 text-center text-[11px] text-muted-foreground">
            {day}
          </span>
        ))}
        {Array.from({ length: before }, (_, index) => (
          <span key={`before-${index}`} aria-hidden />
        ))}
        {buckets.map((bucket) => (
          <Tooltip key={bucket.start}>
            <TooltipTrigger
              render={
                <span
                  role="gridcell"
                  aria-label={tip(bucket, false)}
                  className={cn("mark grid size-10 place-items-end p-1.5 text-[10px] leading-none tabular-nums", LEVELS[level(bucket[metric], max)], level(bucket[metric], max) >= 3 ? "text-background" : "text-muted-foreground")}
                />
              }
            >
              {dateText(dateOf(bucket.start), DAY_NUMBER)}
            </TooltipTrigger>
            <TooltipContent>{tip(bucket, false)}</TooltipContent>
          </Tooltip>
        ))}
      </div>
      <dl className="flex min-w-44 flex-col gap-3 pt-6 text-sm">
        <div className="flex flex-col gap-0.5">
          <dt className="text-xs text-muted-foreground">{t("usage.chart.busiest")}</dt>
          <dd>{busiest[metric] > 0 ? `${dateText(dateOf(busiest.start), DAY)} · ${valueText(metric, busiest)}` : t("usage.chart.noneYet")}</dd>
        </div>
        <div className="flex flex-col gap-0.5">
          <dt className="text-xs text-muted-foreground">{t("usage.chart.activeDays")}</dt>
          <dd className="tabular-nums">{t("usage.chart.activeOf", { active, days: buckets.length })}</dd>
        </div>
        <div aria-hidden className="flex items-center gap-1 pt-1 text-[11px] text-muted-foreground">
          {t("usage.chart.less")}
          {LEVELS.map((fill) => (
            <span key={fill} className={cn("mark size-3", fill)} />
          ))}
          {t("usage.chart.more")}
        </div>
      </dl>
    </div>
  );
}

/** Round tops for the scale, as shares of a power of ten. Close steps, so the busiest bar nearly reaches the top. */
const STEPS = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];

/** A round top for the scale, at least the busiest bar, such as 40 for 34. */
function niceTop(max: number): number {
  if (max <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(max));
  return STEPS.map((step) => step * power).find((top) => top >= max) ?? 10 * power;
}

/** A round price without cents, such as "$40". */
const WHOLE_DOLLARS = { style: "currency", currency: "USD", currencyDisplay: "narrowSymbol" } as const;

/** 7 days or 12 months as bars on one scale, with three quiet lines to read it by. */
function Bars({ buckets, metric, max, monthly }: { buckets: readonly UsageBucket[]; metric: Metric; max: number; monthly: boolean }) {
  const top = niceTop(max);
  const lines = [top, top / 2, 0];
  const label = (value: number) => (metric !== "usd" ? countText(Math.round(value)) : Number.isInteger(value) ? numberText(value, 0, WHOLE_DOLLARS) : dollars(value));
  return (
    <div className="flex gap-3">
      <div aria-hidden className="flex h-44 flex-col justify-between pb-0 text-right text-[11px] leading-none text-muted-foreground tabular-nums">
        {lines.map((value) => (
          <span key={value} className="-translate-y-1/2 first:translate-y-0 last:translate-y-0">
            {label(value)}
          </span>
        ))}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div role="list" aria-label={t(monthly ? "usage.chart.byMonth" : "usage.chart.byDay")} className="relative flex h-44 items-end gap-2 border-b border-border">
          {lines.slice(0, 2).map((value) => (
            <span key={value} aria-hidden className="absolute inset-x-0 border-t border-border/50" style={{ bottom: `${(value / top) * 100}%` }} />
          ))}
          {buckets.map((bucket) => {
            const value = bucket[metric];
            return (
              <Tooltip key={bucket.start}>
                <TooltipTrigger render={<div role="listitem" aria-label={tip(bucket, monthly)} className="group relative flex h-full flex-1 items-end justify-center" />}>
                  <span className="mark-bar w-full max-w-12 bg-foreground/70 transition-colors group-hover:bg-foreground" style={{ height: value > 0 ? `max(2px, ${(value / top) * 100}%)` : 0 }} />
                </TooltipTrigger>
                <TooltipContent>{tip(bucket, monthly)}</TooltipContent>
              </Tooltip>
            );
          })}
        </div>
        <div aria-hidden className="flex gap-2 text-[11px] text-muted-foreground">
          {buckets.map((bucket) => (
            <span key={bucket.start} className="flex-1 truncate text-center">
              {monthly ? dateText(dateOf(bucket.start), MONTH_SHORT) : t("usage.chart.weekday", { weekday: dateText(dateOf(bucket.start), WEEKDAY), day: dateText(dateOf(bucket.start), DAY_NUMBER) })}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
