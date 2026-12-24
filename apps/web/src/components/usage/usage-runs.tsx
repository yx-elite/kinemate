"use client";

import type { RunEnd, UsageLine } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { cn } from "cn";
import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { kindName } from "@/components/provider/providers";
import { timeText } from "@/components/settings/plan-limits";
import { type DotState, StatusDot } from "@/components/status-dot";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { countText, endShort, modelName, secondsText, usdText } from "@/lib/run-text";

/** The dot of each end: green when done, amber when a limit stopped it, red when it failed, none when someone stopped it. */
const END_DOTS: Partial<Record<RunEnd, DotState>> = { done: "ok", "spending-limit": "busy", "time-limit": "busy", "plan-limit": "busy", failed: "bad" };

const COLUMNS = ["when", "where", "model", "in", "out", "cacheRead", "cost", "took", "result"] as const;
/** Columns of numbers, which line up on the right. */
const NUMBERS = new Set<(typeof COLUMNS)[number]>(["in", "out", "cacheRead", "cost", "took"]);

type Props = { runs: readonly UsageLine[]; count: number; page: number; pages: number; size: number; onPage: (page: number) => void };

/**
 * One page of runs, newest first: when, where and what you asked, who ran it, the tokens, what it
 * cost and how it ended. A plan run shows its value at API prices. "≈" marks a cost Kinemate
 * estimated from the tokens, and "Unknown" one it has no price for.
 */
export function UsageRuns({ runs, count, page, pages, size, onPage }: Props) {
  const first = (page - 1) * size + 1;
  return (
    <div className="flex flex-col">
      <ScrollArea>
        <table className="w-full min-w-[820px] border-collapse text-[13px]">
          <thead>
            <tr className="border-b border-border/50 text-left text-xs text-muted-foreground">
              {COLUMNS.map((column) => (
                <th key={column} scope="col" className={cn("px-3 py-2.5 align-bottom font-medium first:pl-4 last:pr-4", NUMBERS.has(column) && "text-right")}>
                  {t(`usage.runs.columns.${column}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {runs.length === 0 && (
              <tr>
                <td colSpan={COLUMNS.length} className="px-4 py-8 text-center text-muted-foreground">
                  {t("usage.runs.none")}
                </td>
              </tr>
            )}
            {runs.map((line) => (
              <Run key={`${line.at}-${line.module.id}`} line={line} />
            ))}
          </tbody>
        </table>
      </ScrollArea>
      <div className="flex items-center justify-between gap-3 border-t border-border/50 py-2 pr-2.5 pl-4 text-[13px] text-muted-foreground">
        <span className="tabular-nums">{count === 0 ? t("usage.runs.noneShown") : t("usage.runs.shown", { first, last: first + runs.length - 1, all: count })}</span>
        <div className="flex items-center gap-1">
          <Button variant="quiet" size="icon-sm" aria-label={t("usage.runs.newer")} disabled={page <= 1} onClick={() => onPage(page - 1)}>
            <ChevronLeft />
          </Button>
          <span className="min-w-12 text-center tabular-nums">
            {page} / {pages}
          </span>
          <Button variant="quiet" size="icon-sm" className="-mr-1.5" aria-label={t("usage.runs.older")} disabled={page >= pages} onClick={() => onPage(page + 1)}>
            <ChevronRight />
          </Button>
        </div>
      </div>
    </div>
  );
}

function Run({ line }: { line: UsageLine }) {
  const dot = END_DOTS[line.ended];
  const cell = "px-3 py-2.5 whitespace-nowrap first:pl-4 last:pr-4";
  const number = cn(cell, "text-right tabular-nums");
  return (
    <tr className="border-b border-border/50 last:border-b-0">
      <td className={`${cell} text-muted-foreground`}>{timeText(line.at)}</td>
      <td className={`${cell} max-w-72`}>
        <Link href={`/workspaces/${line.workspace.id}/modules/${line.module.id}`} className="block truncate underline-offset-4 hover:underline">
          {line.workspace.name} › {line.module.name}
        </Link>
        {line.asked && <span className="block truncate text-xs text-muted-foreground">{line.asked}</span>}
      </td>
      <td className={cell}>
        <span className="block">{kindName(line.adapter)}</span>
        <span className="block text-xs text-muted-foreground">{line.model ? modelName(line.model) : t("usage.runs.defaultModel")}</span>
      </td>
      <td className={number}>{countText(line.tokens.in + line.tokens.cacheWrite)}</td>
      <td className={number}>{countText(line.tokens.out)}</td>
      <td className={`${number} text-muted-foreground`}>{countText(line.tokens.cacheRead)}</td>
      <td className={number}>{line.unpriced ? <span className="text-muted-foreground">{t("usage.runs.costUnknown")}</span> : `${line.usdExact ? "" : "≈ "}${usdText({ usd: line.usd, usdExact: true })}`}</td>
      <td className={`${number} text-muted-foreground`}>{secondsText(line.seconds)}</td>
      <td className={cell}>{dot ? <StatusDot state={dot}>{endShort(line.ended)}</StatusDot> : <span className="text-muted-foreground">{endShort(line.ended)}</span>}</td>
    </tr>
  );
}
