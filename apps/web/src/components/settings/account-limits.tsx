"use client";

import type { Provider, ProviderKind, UsageStart, UsageTotal } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { RefreshCw } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Reveal } from "@/components/reveal";
import { useIconHover } from "@/components/animated-icon";
import { GaugeIcon } from "@/components/icons/gauge";
import { KeyIcon } from "@/components/icons/key";
import { kindName } from "@/components/provider/providers";
import { ProviderMark } from "@/components/provider-mark";
import { SettingsCard, SettingsRow } from "@/components/settings/settings-card";
import { PlanLimits, timeText } from "@/components/settings/plan-limits";
import { SpendingLimit, useSpendingLimit } from "@/components/settings/spending-limit";
import { useUsage } from "@/components/settings/use-usage";
import { Tag } from "@/components/tag";
import { Button, buttonVariants } from "@/components/ui/button";
import { tokensText, totalUsdText } from "@/lib/run-text";

/** `start`: how the AI you chose is paid for and its runs added up, as the page was drawn, until a newer read. */
type Props = { provider: Provider; start: UsageStart; spendingLimitUsd: number; spendingLimitOn: boolean };

/**
 * Settings › AI › Account and limits: who pays for the AI you chose above, and where a run stops. On
 * a plan, such as a Claude plan, the plan and its account, read from the AI's program (its limits
 * show in the AI provider card, `PlanLimitsRow`); with an API key, what it paid and its spending limit.
 * When you choose another AI, the card turns to it once its read answers, with the side panel's box.
 */
export function AccountLimits({ provider, start, spendingLimitUsd, spendingLimitOn }: Props) {
  const { kind, summary, plan, onPlan, withKey, exact, program } = useAccount(provider, start);
  // Kept here, above the rows that turn with the AI, so a switch never shows an older limit.
  const limit = useSpendingLimit({ spendingLimitUsd, spendingLimitOn });
  return (
    <SettingsCard title={t("settings.ai.account.title")} turn={`${kind}:${onPlan ? "plan" : "paid"}`} description={onPlan ? t("settings.ai.account.aboutPlan", { program }) : withKey ? t("settings.ai.account.aboutKey") : t("settings.ai.account.aboutProgram", { program })}>
      {onPlan ? (
        <SettingsRow label={t("settings.ai.account.signedInAs")}>
          <Account
            kind={kind}
            name={plan?.plan ?? t("settings.ai.account.programPlan", { program })}
            tag={t("settings.ai.account.plan")}
            detail={plan === undefined ? t("settings.ai.account.readingPlan") : plan?.email}
          />
        </SettingsRow>
      ) : (
        <SettingsRow label={t("settings.ai.account.paidBy")}>
          {withKey ? (
            <Account icon={KeyIcon} name={t("settings.ai.account.key")} tag={t("settings.ai.account.payAsYouGo")} detail={t("settings.ai.account.keyKept")} />
          ) : (
            <Account icon={GaugeIcon} name={program} tag={t("settings.ai.account.payAsYouGo")} detail={t("settings.ai.account.paidThrough", { program })} />
          )}
        </SettingsRow>
      )}
      {!onPlan && (
        <SettingsRow label={t("settings.ai.spent.name")} tag={!exact && <Tag>{t("settings.ai.spent.estimated")}</Tag>} description={exact ? undefined : t("settings.ai.spent.noPrice", { program })}>
          <div className="grid grid-cols-3 gap-4">
            <Total label={t("settings.ai.spent.today")} total={summary.today} />
            <Total label={t("settings.ai.spent.week")} total={summary.week} />
            <Total label={t("settings.ai.spent.month")} total={summary.month} />
          </div>
        </SettingsRow>
      )}
      <SettingsRow
        label={t("settings.ai.spendingLimit.name")}
        description={t(onPlan ? "settings.ai.spendingLimit.aboutPlan" : exact ? "settings.ai.spendingLimit.aboutExact" : "settings.ai.spendingLimit.aboutEstimated")}
      >
        <SpendingLimit state={limit} onPlan={onPlan} />
      </SettingsRow>
      <SettingsRow
        label={t("settings.ai.account.allRuns")}
        action={
          <Link href="/settings/usage" className={buttonVariants({ variant: "link", size: "sm", className: "-mr-2.5" })}>
            {t("settings.ai.account.usage")}
          </Link>
        }
      />
    </SettingsCard>
  );
}

/**
 * Who pays for `provider` and how, as the page was drawn (`start`) and then as the helper reads it.
 * Just after you choose another AI, the old AI's read stays whole until the new one answers, so the
 * card never mixes the new AI's name with the old AI's plan.
 */
function useAccount(provider: Provider, start: UsageStart) {
  const { summary = start.summary, plan, refresh, provider: read, planLimit = start.planLimit, withKey = start.withKey, exactCost = start.exactCost } = useUsage(start);
  const kind = read ?? provider.kind;
  return { kind, read, summary, plan, refresh, onPlan: planLimit, withKey, exact: exactCost, limits: plan?.limits.length ? plan.limits : summary.limits, program: kindName(kind) };
}

export type AccountProps = Pick<Props, "provider" | "start">;

/**
 * Settings › AI › AI provider: every window of your plan's limit, read from the AI's program, under
 * the AI you use (`show`). Nothing with an API key or for an AI you pay as you go. Just after you
 * choose another AI, it waits for that AI's read, so it never shows the old AI's limits; then it
 * opens and its bars fill from empty, as they do when it opens after the page was drawn.
 */
export function PlanLimitsRow({ provider, start, show }: AccountProps & { show: boolean }) {
  const { read, onPlan, ...account } = useAccount(provider, start);
  // Shown when the page was drawn: its bars stand still. Any later opening fills them.
  const [drawnOpen] = useState(show && onPlan);
  return <Reveal show={show && onPlan && (!read || read === provider.kind)}><LimitsRow {...account} grow={!drawnOpen} /></Reveal>;
}

function LimitsRow({ plan, refresh, limits, program, grow }: Omit<ReturnType<typeof useAccount>, "read" | "onPlan"> & { grow: boolean }) {
  return (
    <SettingsRow
      label={t("settings.ai.planLimits.name")}
      description={plan?.limits.length ? t("settings.ai.planLimits.all") : limits.length ? t("settings.ai.planLimits.lastRun", { time: timeText(limits[0].seenAt), program }) : t("settings.ai.planLimits.notYet", { program })}
      action={<Reread at={limits[0]?.seenAt} onRead={refresh} />}
    >
      {limits.length > 0 && (
        <div className="flex flex-col gap-3.5">
          <PlanLimits limits={limits} grow={grow} />
          {plan && plan.extraUsage !== null && (
            <div className="flex justify-between gap-3 text-sm text-muted-foreground">
              <span>{t("settings.ai.planLimits.extra")}</span>
              <span>{t(plan.extraUsage ? "settings.ai.planLimits.extraOn" : "settings.ai.planLimits.extraOff")}</span>
            </div>
          )}
        </div>
      )}
    </SettingsRow>
  );
}

/** Who pays, beside an icon: on a plan the AI's mark (`kind`), which stays still as a brand logo, else `icon`. */
function Account({ icon: Icon = GaugeIcon, kind, name, tag, detail }: { icon?: typeof GaugeIcon | typeof KeyIcon; kind?: ProviderKind; name: string; tag: string; detail?: string }) {
  const { ref, hover } = useIconHover();
  return (
    <div className="flex h-9 items-center gap-3" {...hover}>
      <span className="tile-lg">
        {kind ? <ProviderMark kind={kind} size={18} /> : <Icon ref={ref} size={18} />}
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
      {reading ? t("settings.ai.planLimits.reading") : at ? t("settings.ai.planLimits.readAt", { time: timeText(at) }) : t("settings.ai.planLimits.readNow")}
    </Button>
  );
}

function Total({ label, total }: { label: string; total: UsageTotal }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="text-base font-medium tabular-nums">{totalUsdText(total)}</span>
      <span className="text-xs text-muted-foreground">
        {t("counts.runs", { count: total.runs })} · {tokensText(total)}
      </span>
    </div>
  );
}
