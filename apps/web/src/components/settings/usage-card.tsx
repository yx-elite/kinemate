import type { Provider, UsageLine, UsageSummary, UsageTotal } from "@kinemate/schema";
import { SettingsCard, SettingsRow } from "@/components/settings/settings-card";
import { SpendingLimit } from "@/components/settings/spending-limit";
import { PlanLimits, timeText } from "@/components/settings/plan-limits";
import { END_WORDS, modelName, tokensText, usdText } from "@/lib/run-text";

/**
 * Settings › AI › Usage: where a run stops, the plan's limit as the last run saw it, and this
 * computer's runs added up and listed. Plan runs show their cost at API prices, as they are part of
 * the plan; API key runs show what the key paid.
 */
export function UsageCard({ summary, provider, spendingLimitUsd }: { summary: UsageSummary; provider: Provider | null; spendingLimitUsd: number }) {
  const onPlan = provider?.kind !== "api-key";
  return (
    <SettingsCard title="Usage" description="The AI runs on this computer. Teammates never see them.">
      <SettingsRow label="Spending limit" description="A run stops when it reaches this, at API prices. A normal run costs about $0.30, a big machine up to $1.">
        <SpendingLimit saved={spendingLimitUsd} />
      </SettingsRow>
      {summary.limits.length > 0 && (
        <SettingsRow label="Plan limit" description={`As of your last run, ${timeText(summary.limits[0].seenAt)}. Kinemate never asks Claude just to check it.`}>
          <PlanLimits limits={summary.limits} />
        </SettingsRow>
      )}
      {summary.recent.length === 0 ? (
        <SettingsRow label="No runs yet" description="Each AI run on this computer shows here, with what it cost." />
      ) : (
        <>
          <SettingsRow label="Totals" description={onPlan ? "At API prices. Runs on your Claude plan are included in it." : "What your API key paid."}>
            <div className="grid grid-cols-3 gap-4">
              <Total label="Today" total={summary.today} />
              <Total label="This week" total={summary.week} />
              <Total label="This month" total={summary.month} />
            </div>
          </SettingsRow>
          <SettingsRow label="Recent runs">
            <ul aria-label="Recent runs" className="divide-y divide-border/50">
              {summary.recent.map((line) => (
                <RecentRun key={`${line.at}-${line.module.id}`} line={line} />
              ))}
            </ul>
          </SettingsRow>
        </>
      )}
    </SettingsCard>
  );
}

function Total({ label, total }: { label: string; total: UsageTotal }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="text-base font-medium tabular-nums">{usdText({ usd: total.usd, usdExact: true })}</span>
      <span className="text-xs text-muted-foreground">
        {total.runs} {total.runs === 1 ? "run" : "runs"} · {tokensText(total)}
      </span>
    </div>
  );
}

function RecentRun({ line }: { line: UsageLine }) {
  const plan = line.adapter === "claude-code";
  return (
    <li className="flex items-start justify-between gap-4 py-2.5 first:pt-0 last:pb-0">
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="truncate">
          {line.workspace.name} › {line.module.name}
        </span>
        <span className="text-xs text-muted-foreground">
          {timeText(line.at)} · {modelName(line.model)} · {tokensText(line)} · <span className={line.ended === "failed" ? "text-bad" : undefined}>{END_WORDS[line.ended]}</span>
        </span>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-0.5">
        <span className="tabular-nums">{plan ? `about ${usdText({ usd: line.usd, usdExact: true })}` : usdText(line)}</span>
        {plan && <span className="text-xs text-muted-foreground">in your plan</span>}
      </div>
    </li>
  );
}
