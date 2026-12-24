"use client";

import { AppSettings } from "@kinemate/schema";
import { numberText, t } from "@kinemate/words";
import { useState } from "react";
import { ErrorNote } from "@/components/error-note";
import { Segmented } from "@/components/segmented";
import { Switch } from "@/components/ui/switch";
import { useSavedSetting } from "@/hooks/use-saved-setting";
import { api } from "@/lib/api";

/** The limits to choose from, in US dollars. A limit set another way shows among them. */
const LIMITS = [1, 2, 5, 10];
/** Whole dollars without cents, such as "$5". */
const DOLLARS = { style: "currency", currency: "USD", currencyDisplay: "narrowSymbol", minimumFractionDigits: 0 } as const;

type Limit = { spendingLimitUsd: number; spendingLimitOn: boolean };

/**
 * The spending limit as the page shows it, and `save`, which saves a change at once; a failed save puts
 * back the limit last saved, unless a newer change came after it. Kept by the card, above the rows that
 * turn with the AI you use, so a switch never draws the limit again from what the page was sent with.
 */
export function useSpendingLimit(saved: Limit) {
  const [limit, setLimit] = useState(saved);
  const { change: save, error } = useSavedSetting(limit, setLimit, (change) => api.post("settings", AppSettings, change));
  return { limit, error, save };
}

/**
 * Where a run with an API key stops, in US dollars, and whether it stops at all, from
 * `useSpendingLimit`. On a plan both stay greyed: the plan has its own limits.
 */
export function SpendingLimit({ state: { limit, error, save }, onPlan }: { state: ReturnType<typeof useSpendingLimit>; onPlan: boolean }) {
  const choices = [...new Set([...LIMITS, limit.spendingLimitUsd])].sort((a, b) => a - b).map((usd) => ({ value: String(usd), label: numberText(usd, 2, DOLLARS) }));
  const on = limit.spendingLimitOn && !onPlan;

  return (
    <div className="flex flex-col items-start gap-2">
      <div className="flex w-full flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 text-sm">
          <Switch label={t("settings.ai.spendingLimit.switch")} checked={on} disabled={onPlan} onChange={(spendingLimitOn) => save({ spendingLimitOn })} />
          <span className={onPlan ? "text-muted-foreground" : undefined}>{t(onPlan ? "settings.ai.spendingLimit.offOnPlan" : on ? "settings.ai.spendingLimit.stopAt" : "settings.ai.spendingLimit.none")}</span>
        </div>
        <Segmented label={t("settings.ai.spendingLimit.amount")} value={String(limit.spendingLimitUsd)} disabled={!on} onChange={(value) => save({ spendingLimitUsd: Number(value) })} choices={choices} />
      </div>
      <ErrorNote>{error}</ErrorNote>
    </div>
  );
}
