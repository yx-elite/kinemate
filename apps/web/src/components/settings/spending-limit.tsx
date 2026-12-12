"use client";

import { AppSettings } from "@kinemate/schema";
import { useState } from "react";
import { ErrorNote } from "@/components/error-note";
import { Segmented } from "@/components/segmented";
import { Switch } from "@/components/ui/switch";
import { api } from "@/lib/api";

/** The limits to choose from, in US dollars. A limit set another way shows among them. */
const LIMITS = [1, 2, 5, 10];

type Limit = { spendingLimitUsd: number; spendingLimitOn: boolean };

/**
 * Where a run with an API key stops, in US dollars, and whether it stops at all. A change is saved
 * at once; a failed save puts the old one back. On a Claude plan both stay greyed: the plan has its
 * own limits.
 */
export function SpendingLimit({ saved, onPlan }: { saved: Limit; onPlan: boolean }) {
  const [limit, setLimit] = useState(saved);
  const [error, setError] = useState<string>();
  const choices = [...new Set([...LIMITS, limit.spendingLimitUsd])].sort((a, b) => a - b).map((usd) => ({ value: String(usd), label: `$${usd}` }));
  const on = limit.spendingLimitOn && !onPlan;

  async function save(change: Partial<Limit>) {
    const before = limit;
    setLimit({ ...limit, ...change });
    setError(undefined);
    try {
      await api.post("settings", AppSettings, change);
    } catch (failure) {
      setLimit(before);
      setError(`The limit was not saved. ${(failure as Error).message}`);
    }
  }

  return (
    <div className="flex flex-col items-start gap-2">
      <div className="flex w-full flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 text-sm">
          <Switch label="Stop a run at a spending limit" checked={on} disabled={onPlan} onChange={(spendingLimitOn) => void save({ spendingLimitOn })} />
          <span className={onPlan ? "text-muted-foreground" : undefined}>{onPlan ? "Off on a Claude plan" : on ? "Stop a run at" : "No limit"}</span>
        </div>
        <Segmented label="Spending limit" value={String(limit.spendingLimitUsd)} disabled={!on} onChange={(value) => void save({ spendingLimitUsd: Number(value) })} choices={choices} />
      </div>
      <ErrorNote>{error}</ErrorNote>
    </div>
  );
}
