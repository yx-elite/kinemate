"use client";

import type { Provider, UsageSummary, UsageTotal } from "@kinemate/schema";
import { RefreshCw } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useIconHover } from "@/components/animated-icon";
import { ClaudeIcon } from "@/components/icons/claude";
import { GaugeIcon } from "@/components/icons/gauge";
import { KeyIcon } from "@/components/icons/key";
import { KIND_NAMES } from "@/components/provider/ai-status";
import { SettingsCard, SettingsRow } from "@/components/settings/settings-card";
import { PlanLimits, timeText } from "@/components/settings/plan-limits";
import { SpendingLimit } from "@/components/settings/spending-limit";
import { useUsage } from "@/components/settings/use-usage";
import { Tag } from "@/components/tag";
import { Button, buttonVariants } from "@/components/ui/button";
import { tokensText, usdText } from "@/lib/run-text";

/** `usuallyOnPlan`: how this AI usually pays, until the helper says how your own is reached, such as Codex on an API key. */
type Props = { provider: Provider; usuallyOnPlan: boolean; summary: UsageSummary; spendingLimitUsd: number; spendingLimitOn: boolean };

/**
 * Settings › AI › Account and limits: who pays for the AI you chose above, how much of it is left,
 * and where a run stops. On a plan, such as a Claude plan, the plan, its account and every window of
 * its limit, read from the AI's program; with an API key, what it paid and its spending limit. It sits beside the
 * card that chooses the AI, so another one later gets a card like it.
 */
export function AccountLimits({ provider, usuallyOnPlan, summary: initial, spendingLimitUsd, spendingLimitOn }: Props) {
  const { summary = initial, plan, refresh, provider: read, planLimit } = useUsage(initial);
  const onPlan = read === provider.kind && planLimit !== undefined ? planLimit : usuallyOnPlan;
  const limits = plan?.limits.length ? plan.limits : summary.limits;
  const program = KIND_NAMES[provider.kind];
  return (
    <SettingsCard title="Account and limits" description={onPlan ? `Read from ${program}. Reading it doesn't use your plan.` : "What your API key paid for runs on this computer."}>
      {onPlan ? (
        <SettingsRow label="Signed in as" action={<Reread at={limits[0]?.seenAt} onRead={refresh} />}>
          <Account
            icon={provider.kind === "claude-code" ? ClaudeIcon : GaugeIcon}
            name={plan?.plan ?? `${program} plan`}
            tag="Plan"
            detail={plan === undefined ? "Reading your plan…" : plan?.email}
          />
        </SettingsRow>
      ) : (
        <SettingsRow label="Paid by">
          <Account icon={KeyIcon} name="API key" tag="Pay as you go" detail="Kept in this computer's keychain" />
        </SettingsRow>
      )}
      {onPlan ? (
        <SettingsRow
          label="Plan limits"
          description={plan?.limits.length ? "Every limit your plan has. When one is full, runs wait until it resets." : limits.length ? `As your last run left them, ${timeText(limits[0].seenAt)}. ${program} couldn't read your plan just now.` : `Shown once ${program} can read your plan, or after your first run.`}
        >
          {limits.length > 0 && (
            <div className="flex flex-col gap-3.5">
              <PlanLimits limits={limits} />
              {plan && plan.extraUsage !== null && (
                <div className="flex justify-between gap-3 text-sm text-muted-foreground">
                  <span>Extra usage</span>
                  <span>{plan.extraUsage ? "On" : "Off"}</span>
                </div>
              )}
            </div>
          )}
        </SettingsRow>
      ) : (
        <SettingsRow label="Spent">
          <div className="grid grid-cols-3 gap-4">
            <Total label="Today" total={summary.today} />
            <Total label="This week" total={summary.week} />
            <Total label="This month" total={summary.month} />
          </div>
        </SettingsRow>
      )}
      <SettingsRow
        label="Spending limit per run"
        description={onPlan ? "Only for API keys. On a plan, the plan limits above stop runs instead." : "A run stops when it costs this much. A normal run costs about $0.30, a big machine up to $1."}
      >
        <SpendingLimit saved={{ spendingLimitUsd, spendingLimitOn }} onPlan={onPlan} />
      </SettingsRow>
      <SettingsRow
        label="All runs"
        action={
          <Link href="/settings/usage" className={buttonVariants({ variant: "link", size: "sm", className: "-mr-2.5" })}>
            Usage ›
          </Link>
        }
      />
    </SettingsCard>
  );
}

function Account({ icon: Icon, name, tag, detail }: { icon: typeof ClaudeIcon | typeof GaugeIcon | typeof KeyIcon; name: string; tag: string; detail?: string }) {
  const { ref, hover } = useIconHover();
  return (
    <div className="flex h-9 items-center gap-3" {...hover}>
      <span className="tile-lg">
        <Icon ref={ref} size={18} />
      </span>
      <div className="flex min-w-0 flex-col leading-[18px]">
        <span className="flex items-center gap-2 font-medium">
          {name}
          <Tag>{tag}</Tag>
        </span>
        {detail && <span className="truncate text-[13px] text-muted-foreground">{detail}</span>}
      </div>
    </div>
  );
}

/** When the limits were read, and a button that reads them again now. */
function Reread({ at, onRead }: { at?: string; onRead: () => Promise<void> }) {
  const [reading, setReading] = useState(false);
  return (
    <Button
      variant="quiet"
      size="sm"
      className="-mr-2.5"
      disabled={reading}
      onClick={async () => {
        setReading(true);
        await onRead().finally(() => setReading(false));
      }}
    >
      <RefreshCw aria-hidden />
      {reading ? "Reading…" : at ? `Read ${timeText(at)}` : "Read now"}
    </Button>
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
