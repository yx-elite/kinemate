"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { type PlanUsage, type ProviderKind, type UsageSummary, type UsageTotal } from "@kinemate/schema";
import { useState } from "react";
import { useIconHover } from "@/components/animated-icon";
import { KeyIcon } from "@/components/icons/key";
import { ProviderIcon } from "@/components/icons/provider";
import { KIND_NAMES } from "@/components/provider/providers";
import { Turn } from "@/components/reveal";
import { PlanLimits } from "@/components/settings/plan-limits";
import { useUsage } from "@/components/settings/use-usage";
import { totalUsdText } from "@/lib/run-text";

/**
 * At the foot of the side panel: who pays for the AI and how much is left. On a plan, such as a
 * Claude plan, the AI's mark, the plan's name, the account's email and every window of its limit;
 * with an API key, what today and this month cost. The limits come from the AI's program, or from
 * the newest run when it can't answer.
 * When you choose another AI it reads again, and keeps showing the old one until the new one
 * answers. Then the old words fade up and away, the new ones rise in, the box eases to its new
 * height and the new bars fill from empty.
 * Clicking it opens Settings › AI. It shows once the AI is set up, and never asks the AI anything.
 */
export function UsageTracker() {
  const { summary, provider, planLimit: onPlan, plan, withKey } = useUsage();
  if (!summary || !provider) return null;
  return <UsageBox summary={summary} provider={provider} onPlan={onPlan ?? false} withKey={withKey ?? true} plan={plan} />;
}

/** `withKey`: paid as you go with a key saved in Kinemate. Without one, such as OpenCode, the AI's own setup pays, and the box names it. */
function UsageBox({ summary, provider, onPlan, withKey, plan }: { summary: UsageSummary; provider: ProviderKind; onPlan: boolean; withKey: boolean; plan?: PlanUsage | null }) {
  const { ref, hover } = useIconHover();
  const shown = `${provider}:${onPlan ? "plan" : "paid"}`;
  // The first AI shown doesn't play: only one you turn to.
  const [first] = useState(shown);
  const program = KIND_NAMES[provider];
  const limits = plan?.limits.length ? plan.limits : summary.limits;
  return (
    <section aria-label="AI usage" className="panel-card card-link relative mx-2 mb-2 flex shrink-0 flex-col overflow-hidden p-3" {...hover}>
      <Turn id={shown} className="flex flex-col gap-3">
        <div className="flex h-9 items-center gap-2.5">
          <span className="tile-lg">{onPlan || !withKey ? <ProviderIcon ref={ref} kind={provider} size={18} /> : <KeyIcon ref={ref} size={18} />}</span>
          <div className="flex min-w-0 flex-1 flex-col justify-center leading-[18px]">
            {/* The whole box opens Settings: the link's hit area covers it. */}
            <Link href="/settings/ai" className="truncate text-[13px] font-medium after:absolute after:inset-0">
              {onPlan ? (plan?.plan ?? `${program} plan`) : withKey ? "API key" : program}
            </Link>
            <span className="truncate text-xs text-muted-foreground">{onPlan ? (plan?.email ?? program) : "Pay as you go"}</span>
          </div>
          <ChevronRight aria-hidden size={14} className="shrink-0 text-muted-foreground" />
        </div>
        {onPlan && limits.length > 0 && <PlanLimits limits={limits} small grow={shown !== first} />}
        {!onPlan && (
          <dl className="flex flex-col gap-1 text-xs">
            <Spent label="Today" total={summary.today} />
            <Spent label="This month" total={summary.month} />
          </dl>
        )}
      </Turn>
    </section>
  );
}

function Spent({ label, total }: { label: string; total: UsageTotal }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="tabular-nums">{totalUsdText(total)}</dd>
    </div>
  );
}
