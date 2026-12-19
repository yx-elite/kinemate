"use client";

import type { RunEnd, UsageLine } from "@kinemate/schema";
import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { KIND_NAMES } from "@/components/provider/providers";
import { timeText } from "@/components/settings/plan-limits";
import { type DotState, StatusDot } from "@/components/status-dot";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { countText, END_SHORT, modelName, secondsText, usdText } from "@/lib/run-text";

/** The dot of each end: green when done, amber when a limit stopped it, red when it failed, none when someone stopped it. */
const END_DOTS: Partial<Record<RunEnd, DotState>> = { done: "ok", "spending-limit": "busy", "time-limit": "busy", "plan-limit": "busy", failed: "bad" };

const COLUMNS = ["When", "Where, and what you asked", "Provider and model", "In", "Out", "Cache read", "Cost", "Took", "Result"] as const;
/** Columns of numbers, which line up on the right. */
const NUMBERS = new Set<string>(["In", "Out", "Cache read", "Cost", "Took"]);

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
                <th key={column} scope="col" className={NUMBERS.has(column) ? "px-3 py-2.5 text-right font-medium whitespace-nowrap first:pl-4 last:pr-4" : "px-3 py-2.5 font-medium whitespace-nowrap first:pl-4 last:pr-4"}>
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {runs.length === 0 && (
              <tr>
                <td colSpan={COLUMNS.length} className="px-4 py-8 text-center text-muted-foreground">
                  No runs in this time.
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
        <span className="tabular-nums">{count === 0 ? "No runs" : `${first}–${first + runs.length - 1} of ${count}`}</span>
        <div className="flex items-center gap-1">
          <Button variant="quiet" size="icon-sm" aria-label="Newer runs" disabled={page <= 1} onClick={() => onPage(page - 1)}>
            <ChevronLeft />
          </Button>
          <span className="min-w-12 text-center tabular-nums">
            {page} / {pages}
          </span>
          <Button variant="quiet" size="icon-sm" className="-mr-1.5" aria-label="Older runs" disabled={page >= pages} onClick={() => onPage(page + 1)}>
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
  const number = `${cell} text-right tabular-nums`;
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
        <span className="block">{KIND_NAMES[line.adapter]}</span>
        <span className="block text-xs text-muted-foreground">{line.model ? modelName(line.model) : "Default model"}</span>
      </td>
      <td className={number}>{countText(line.tokens.in + line.tokens.cacheWrite)}</td>
      <td className={number}>{countText(line.tokens.out)}</td>
      <td className={`${number} text-muted-foreground`}>{countText(line.tokens.cacheRead)}</td>
      <td className={number}>{line.unpriced ? <span className="text-muted-foreground">Unknown</span> : `${line.usdExact ? "" : "≈ "}${usdText({ usd: line.usd, usdExact: true })}`}</td>
      <td className={`${number} text-muted-foreground`}>{secondsText(line.seconds)}</td>
      <td className={cell}>{dot ? <StatusDot state={dot}>{END_SHORT[line.ended]}</StatusDot> : <span className="text-muted-foreground">{END_SHORT[line.ended]}</span>}</td>
    </tr>
  );
}
