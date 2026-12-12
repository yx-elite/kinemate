"use client";

import { AppSettings } from "@kinemate/schema";
import { useState } from "react";
import { ErrorNote } from "@/components/error-note";
import { Segmented } from "@/components/segmented";
import { api } from "@/lib/api";

/** The limits to choose from, in US dollars. A limit set another way shows among them. */
const LIMITS = [1, 2, 5, 10];

/** Where an AI run stops, in US dollars. A choice is saved at once; a failed save puts the old one back. */
export function SpendingLimit({ saved }: { saved: number }) {
  const [limit, setLimit] = useState(saved);
  const [error, setError] = useState<string>();
  const choices = [...new Set([...LIMITS, saved])].sort((a, b) => a - b).map((usd) => ({ value: String(usd), label: `$${usd}` }));

  async function choose(value: string) {
    const before = limit;
    setLimit(Number(value));
    setError(undefined);
    try {
      await api.post("settings", AppSettings, { spendingLimitUsd: Number(value) });
    } catch (failure) {
      setLimit(before);
      setError(`The limit was not saved. ${(failure as Error).message}`);
    }
  }

  return (
    <div className="flex flex-col items-start gap-2">
      <Segmented label="Spending limit" value={String(limit)} onChange={choose} choices={choices} />
      <ErrorNote>{error}</ErrorNote>
    </div>
  );
}
