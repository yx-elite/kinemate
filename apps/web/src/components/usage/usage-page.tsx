"use client";

import { type ProviderKind, type RunEnd, RunEnd as RunEnds, type UsageQuery, UsageRange, UsageReport, type UsageTotal } from "@kinemate/schema";
import { numberText, t } from "@kinemate/words";
import { cn } from "cn";
import { useEffect, useRef, useState } from "react";
import { ErrorNote } from "@/components/error-note";
import { kindName } from "@/components/provider/providers";
import { SectionCard } from "@/components/section-card";
import { Segmented } from "@/components/segmented";
import { type SelectOption, SelectMenu } from "@/components/select-menu";
import { api } from "@/lib/api";
import { costNote, countText, endShort, modelName, secondsText, tokensText, totalUsdText, usdText } from "@/lib/run-text";
import { type Metric, metrics, UsageChart } from "./usage-chart";
import { UsageRuns } from "./usage-runs";

const ranges = () => UsageRange.options.map((value) => ({ value, label: t(`usage.range.${value}`) }));

type Keep = Pick<UsageQuery, "provider" | "workspace" | "model" | "ended">;

/**
 * Settings › Usage: every AI run on this computer over 7 days, 30 days or 12 months. The filters
 * keep one provider, workspace, model or end, and everything below follows them: the totals, the
 * split by provider, the chart and the runs, a page at a time.
 */
export function UsagePage({ initial, pageSize }: { initial: UsageReport; pageSize: number }) {
  const [report, setReport] = useState(initial);
  const [problem, setProblem] = useState<string>();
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
    api.get(`usage/report?${query}`, UsageReport, abort.signal).then(
      (read) => {
        setReport(read);
        setProblem(undefined);
      },
      // One a newer choice stopped is no failure.
      (failure: Error) => !abort.signal.aborted && setProblem(failure.message),
    );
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
          label={t("usage.range.name")}
          value={range}
          choices={ranges()}
          onChange={(next) => {
            setRange(next);
            setPage(1);
          }}
        />
        <div className="flex flex-wrap items-center gap-2">
          <Filter label={t("usage.filters.provider")} all={t("usage.filters.allProviders")} value={keep.provider} options={choices.providers.map((provider) => ({ value: provider, label: kindName(provider) }))} onChange={(provider) => choose({ provider: provider as ProviderKind | undefined })} />
          <Filter label={t("usage.filters.workspace")} all={t("usage.filters.allWorkspaces")} value={keep.workspace} options={choices.workspaces.map(({ id, name }) => ({ value: id, label: name }))} onChange={(workspace) => choose({ workspace })} />
          <Filter label={t("usage.filters.model")} all={t("usage.filters.allModels")} value={keep.model} options={choices.models.map((model) => ({ value: model, label: modelName(model) }))} onChange={(model) => choose({ model })} />
          <Filter label={t("usage.filters.result")} all={t("usage.filters.anyResult")} value={keep.ended} options={RunEnds.options.map((end) => ({ value: end, label: endShort(end) }))} onChange={(ended) => choose({ ended: ended as RunEnd | undefined })} />
        </div>
      </div>

      <ErrorNote>{problem && t("usage.notRead", { why: problem })}</ErrorNote>

      <SectionCard ariaLabel={t("usage.totals.name")}>
        <dl className="grid grid-cols-2 divide-border/50 md:grid-cols-4 md:divide-x">
          <Stat label={t("usage.totals.cost")} value={totalUsdText(report.total)} detail={costNote(report.total)} />
          <Stat label={t("usage.totals.runs")} value={numberText(report.total.runs)} detail={t("usage.totals.inWorkspaces", { count: choices.workspaces.length })} />
          <Stat label={t("usage.totals.tokens")} value={countText(tokens(report.total))} detail={t("usage.totals.fromCache", { tokens: countText(report.total.tokens.cacheRead) })} />
          <Stat
            label={t("usage.totals.average")}
            value={averageText(report.total)}
            detail={report.total.runs ? t("usage.totals.perRun", { time: secondsText(report.seconds / report.total.runs) }) : t("usage.totals.noRuns")}
          />
        </dl>
        {report.byProvider.length > 0 && <ByProvider rows={report.byProvider} chosen={keep.provider} />}
      </SectionCard>

      <SectionCard title={t("usage.chart.title")} description={t(`usage.chart.about.${range}`)} actions={<Segmented label={t("usage.chart.count")} size="sm" value={metric} onChange={setMetric} choices={metrics()} />}>
        <div className="p-4">
          <UsageChart range={report.range} buckets={report.buckets} metric={metric} />
        </div>
      </SectionCard>

      <SectionCard title={t("usage.runs.title")} description={t("usage.runs.about")}>
        <UsageRuns runs={report.runs} count={report.count} page={report.page} pages={report.pages} size={pageSize} onPage={setPage} />
      </SectionCard>
    </div>
  );
}

/** What a run cost on average, counting only the runs with a price. */
function averageText(total: UsageTotal): string {
  const priced = total.runs - total.unpriced;
  if (total.runs === 0) return "–";
  return priced === 0 ? t("runs.cost.unknown") : usdText({ usd: total.usd / priced, usdExact: total.estimated + total.unpriced === 0 });
}

function tokens(total: UsageTotal): number {
  return total.tokens.in + total.tokens.out + total.tokens.cacheRead + total.tokens.cacheWrite;
}

function Stat({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 px-4 py-4">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="text-[22px] leading-7 font-semibold tracking-tight tabular-nums">{value}</dd>
      <p className="text-[13px] text-muted-foreground">{detail}</p>
    </div>
  );
}

/** Each provider's share of the cost, its runs and tokens. The one the filter keeps is in full colour, the rest quiet. */
function ByProvider({ rows, chosen }: { rows: UsageReport["byProvider"]; chosen?: ProviderKind }) {
  const all = rows.reduce((sum, row) => sum + row.total.usd, 0);
  return (
    <div className="flex flex-col gap-3 border-t border-border/50 px-4 py-4">
      <h3 className="text-xs font-medium text-muted-foreground">{t("usage.totals.byProvider")}</h3>
      <ul className="flex flex-col gap-3">
        {rows.map(({ provider, total }) => {
          const share = all > 0 ? Math.round((total.usd / all) * 100) : 0;
          return (
            <li key={provider} className={cn("grid grid-cols-[minmax(7rem,10rem)_1fr_auto] items-center gap-4 text-sm", chosen && chosen !== provider && "text-muted-foreground")}>
              <span className="truncate">{kindName(provider)}</span>
              <div role="meter" aria-label={t("usage.totals.share", { provider: kindName(provider) })} aria-valuemin={0} aria-valuemax={100} aria-valuenow={share} className="meter h-1.5 w-full overflow-hidden bg-muted">
                <div className="meter h-full bg-foreground" style={{ width: `${share}%` }} />
              </div>
              <span className="text-right tabular-nums">
                {t("counts.runs", { count: total.runs })} · {tokensText(total)} · {totalUsdText(total)}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** One filter: a button that shows what it keeps, and a menu to choose another. "All" keeps everything. */
function Filter({ label, all, value, options, onChange }: { label: string; all: string; value?: string; options: SelectOption<string>[]; onChange: (value: string | undefined) => void }) {
  return <SelectMenu size="default" label={label} value={value ?? ""} options={[{ value: "", label: all }, ...options]} onChange={(next) => onChange(next || undefined)} />;
}
