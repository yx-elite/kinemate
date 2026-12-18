"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { useIconHover } from "@/components/animated-icon";
import { GaugeIcon } from "@/components/icons/gauge";
import { KeyIcon } from "@/components/icons/key";
import { KIND_NAMES } from "@/components/provider/ai-status";
import { PlanLimits } from "@/components/settings/plan-limits";
import { useUsage } from "@/components/settings/use-usage";
import { usdText } from "@/lib/run-text";

/**
 * At the foot of the side panel: who pays for the AI and how much is left. On a plan, such as a
 * Claude plan, the plan's name, the account's email and every window of its limit; with an API key,
 * what today and this month cost. The limits come from the AI's program, or from the newest run
 * when it can't answer.
 * Clicking it opens Settings › AI. It shows once the AI is set up, and never asks the AI anything.
 */
export function UsageTracker() {
  const { summary, provider, planLimit: onPlan, plan } = useUsage();
  const { ref, hover } = useIconHover();
  if (!summary || !provider) return null;
  const program = KIND_NAMES[provider];
  const limits = plan?.limits.length ? plan.limits : summary.limits;
  const Icon = onPlan ? GaugeIcon : KeyIcon;
  return (
    <section aria-label="AI usage" className="panel-card card-link relative mx-2 mb-2 flex shrink-0 flex-col gap-3 p-3" {...hover}>
      <div className="flex h-9 items-center gap-2.5">
        <span className="tile-lg">
          <Icon ref={ref} size={18} />
        </span>
        <div className="flex min-w-0 flex-1 flex-col justify-center leading-[18px]">
          {/* The whole box opens Settings: the link's hit area covers it. */}
          <Link href="/settings/ai" className="truncate text-[13px] font-medium after:absolute after:inset-0">
            {onPlan ? (plan?.plan ?? `${program} plan`) : "API key"}
          </Link>
          <span className="truncate text-xs text-muted-foreground">{onPlan ? (plan?.email ?? program) : "Pay as you go"}</span>
        </div>
        <ChevronRight aria-hidden size={14} className="shrink-0 text-muted-foreground" />
      </div>
      {onPlan && limits.length > 0 && <PlanLimits limits={limits} small />}
      {!onPlan && (
        <dl className="flex flex-col gap-1 text-xs">
          <Spent label="Today" usd={summary.today.usd} />
          <Spent label="This month" usd={summary.month.usd} />
        </dl>
      )}
    </section>
  );
}

function Spent({ label, usd }: { label: string; usd: number }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="tabular-nums">{usdText({ usd, usdExact: true })}</dd>
    </div>
  );
}
