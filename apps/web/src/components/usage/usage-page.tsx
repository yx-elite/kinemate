"use client";

import { type ProviderKind, type RunEnd, RunEnd as RunEnds, type UsageQuery, type UsageRange, UsageReport, type UsageTotal } from "@kinemate/schema";
import { cn } from "cn";
import { ChevronDown } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { KIND_NAMES } from "@/components/provider/ai-status";
import { SectionCard } from "@/components/section-card";
import { Segmented } from "@/components/segmented";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuCheckItem, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { api } from "@/lib/api";
import { countText, END_SHORT, modelName, secondsText, usdText } from "@/lib/run-text";
import { type Metric, METRICS, UsageChart } from "./usage-chart";
import { UsageRuns } from "./usage-runs";

const RANGES = [
  { value: "7d", label: "7 days" },
  { value: "30d", label: "30 days" },
  { value: "12m", label: "12 months" },
] as const;

type Keep = Pick<UsageQuery, "provider" | "workspace" | "model" | "ended">;

/**
 * Settings › Usage: every AI run on this computer over 7 days, 30 days or 12 months. The filters
 * keep one provider, workspace, model or end, and everything below follows them: the totals, the
 * split by provider, the chart and the runs, a page at a time.
 */
export function UsagePage({ initial, pageSize }: { initial: UsageReport; pageSize: number }) {
  const [report, setReport] = useState(initial);
  const [range, setRange] = useState<UsageRange>(initial.range);
  const [keep, setKeep] = useState<Keep>({});
  const [page, setPage] = useState(1);
  const [metric, setMetric] = useState<Metric>("runs");
  const first = useRef(true);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const abort = new AbortController();
    const query = new URLSearchParams(Object.entries({ range, page: String(page), ...keep }).filter((entry): entry is [string, string] => Boolean(entry[1])));
    api.get(`usage/report?${query}`, UsageReport, abort.signal).then(setReport, () => undefined);
    return () => abort.abort();
  }, [range, keep, page]);

  const choose = (change: Keep) => {
    setKeep((kept) => ({ ...kept, ...change }));
    setPage(1);
  };
  const { choices } = report;

  return (
    <div className="flex flex-col gap-stack">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented
          label="Time"
          value={range}
          choices={RANGES}
          onChange={(next) => {
            setRange(next);
            setPage(1);
          }}
        />
        <div className="flex flex-wrap items-center gap-2">
          <Filter label="Provider" all="All providers" value={keep.provider} options={choices.providers.map((provider) => ({ value: provider, label: KIND_NAMES[provider] }))} onChange={(provider) => choose({ provider: provider as ProviderKind | undefined })} />
          <Filter label="Workspace" all="All workspaces" value={keep.workspace} options={choices.workspaces.map(({ id, name }) => ({ value: id, label: name }))} onChange={(workspace) => choose({ workspace })} />
          <Filter label="Model" all="All models" value={keep.model} options={choices.models.map((model) => ({ value: model, label: modelName(model) }))} onChange={(model) => choose({ model })} />
          <Filter label="Result" all="Any result" value={keep.ended} options={RunEnds.options.map((end) => ({ value: end, label: END_SHORT[end] }))} onChange={(ended) => choose({ ended: ended as RunEnd | undefined })} />
        </div>
      </div>

      <SectionCard ariaLabel="Totals">
        <dl className="grid grid-cols-2 divide-border/50 md:grid-cols-4 md:divide-x">
          <Stat label="Cost" value={usdText({ usd: report.total.usd, usdExact: true })} detail={report.byProvider.some(({ provider }) => provider === "claude-code") ? "Plan runs at API prices" : "Paid by your API key"} />
          <Stat label="Runs" value={String(report.total.runs)} detail={`In ${choices.workspaces.length} ${choices.workspaces.length === 1 ? "workspace" : "workspaces"}`} />
          <Stat label="Tokens" value={countText(tokens(report.total))} detail={`${countText(report.total.tokens.cacheRead)} read from the cache`} />
          <Stat
            label="Average run"
            value={report.total.runs ? usdText({ usd: report.total.usd / report.total.runs, usdExact: true }) : "–"}
            detail={report.total.runs ? `${secondsText(report.seconds / report.total.runs)} per run` : "No runs yet"}
          />
        </dl>
        {report.byProvider.length > 0 && <ByProvider rows={report.byProvider} chosen={keep.provider} />}
      </SectionCard>

      <SectionCard title="Activity" description={range === "30d" ? "The last 30 days. A stronger square is a busier day." : range === "7d" ? "The last 7 days." : "The last 12 months."} actions={<Segmented label="Count" size="sm" value={metric} onChange={setMetric} choices={METRICS} />}>
        <div className="p-4">
          <UsageChart range={report.range} buckets={report.buckets} metric={metric} />
        </div>
      </SectionCard>

      <SectionCard title="Runs" description="Newest first. A run on a Claude plan shows its value at API prices, after ≈.">
        <UsageRuns runs={report.runs} count={report.count} page={report.page} pages={report.pages} size={pageSize} onPage={setPage} />
      </SectionCard>
    </div>
  );
}

function tokens(total: UsageTotal): number {
  return total.tokens.in + total.tokens.out + total.tokens.cacheRead + total.tokens.cacheWrite;
}

function Stat({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 px-4 py-4">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="text-[22px] leading-7 font-semibold tracking-tight tabular-nums">{value}</dd>
      <p className="truncate text-[13px] text-muted-foreground">{detail}</p>
    </div>
  );
}

/** Each provider's share of the cost, its runs and tokens. The one the filter keeps is in full colour, the rest quiet. */
function ByProvider({ rows, chosen }: { rows: UsageReport["byProvider"]; chosen?: ProviderKind }) {
  const all = rows.reduce((sum, row) => sum + row.total.usd, 0);
  return (
    <div className="flex flex-col gap-3 border-t border-border/50 px-4 py-4">
      <h3 className="text-xs font-medium text-muted-foreground">By provider</h3>
      <ul className="flex flex-col gap-3">
        {rows.map(({ provider, total }) => {
          const share = all > 0 ? Math.round((total.usd / all) * 100) : 0;
          return (
            <li key={provider} className={cn("grid grid-cols-[minmax(7rem,10rem)_1fr_auto] items-center gap-4 text-sm", chosen && chosen !== provider && "text-muted-foreground")}>
              <span className="truncate">{KIND_NAMES[provider]}</span>
              <div role="meter" aria-label={`${KIND_NAMES[provider]}, share of the cost`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={share} className="meter h-1.5 w-full overflow-hidden bg-muted">
                <div className="meter h-full bg-foreground" style={{ width: `${share}%` }} />
              </div>
              <span className="text-right tabular-nums">
                {total.runs} {total.runs === 1 ? "run" : "runs"} · {countText(tokens(total))} tokens · {usdText({ usd: total.usd, usdExact: true })}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** One filter: a button that shows what it keeps, and a menu to choose another. "All" keeps everything. */
function Filter({ label, all, value, options, onChange }: { label: string; all: string; value?: string; options: { value: string; label: string }[]; onChange: (value: string | undefined) => void }) {
  const current = options.find((option) => option.value === value)?.label ?? all;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="raised" size="sm" aria-label={`${label}: ${current}`} />}>
        <span className="max-w-40 truncate">{current}</span>
        <ChevronDown size={12} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-auto min-w-44">
        <DropdownMenuRadioGroup aria-label={label} value={value ?? ""} onValueChange={(next: string) => onChange(next || undefined)}>
          {[{ value: "", label: all }, ...options].map((option) => (
            <DropdownMenuCheckItem key={option.value} value={option.value}>
              <span className="min-w-0 flex-1 truncate">{option.label}</span>
            </DropdownMenuCheckItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
