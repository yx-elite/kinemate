"use client";

import { UsageSummary } from "@kinemate/schema";
import Link from "next/link";
import { useEffect, useState } from "react";
import { PlanLimits } from "@/components/settings/plan-limits";
import { api } from "@/lib/api";
import { usdText } from "@/lib/run-text";

/** How often the tracker reads the usage again while the window is in front. A local file, so it is cheap. */
const EVERY_MS = 60_000;

/** The newest summary, so a page the panel moves to shows it at once and reads it again behind. */
const kept: { summary?: UsageSummary } = {};

/**
 * At the foot of the side panel: your AI usage at a glance. On a Claude plan, each window of the
 * plan's limit as your last run left it; with an API key, what today and this month cost. Clicking
 * it opens Settings › AI. It shows once this computer has a run, and never asks Claude anything.
 */
export function UsageTracker() {
  const [summary, setSummary] = useState(kept.summary);
  useEffect(() => {
    let live = true;
    const read = () =>
      api.get("usage", UsageSummary).then(
        (read) => {
          kept.summary = read;
          if (live) setSummary(read);
        },
        () => undefined,
      );
    read();
    const timer = setInterval(() => document.visibilityState === "visible" && read(), EVERY_MS);
    window.addEventListener("focus", read);
    return () => {
      live = false;
      clearInterval(timer);
      window.removeEventListener("focus", read);
    };
  }, []);

  const newest = summary?.recent[0];
  if (!summary || !newest) return null;
  const plan = newest.adapter === "claude-code";
  return (
    <section aria-label="AI usage" className="pane card-link relative mx-2 mb-2 flex shrink-0 flex-col gap-2.5 p-3">
      <div className="flex items-baseline justify-between gap-2 text-[13px]">
        {/* The whole box opens Settings: the link's hit area covers it. */}
        <Link href="/settings/ai" className="font-medium after:absolute after:inset-0">
          AI usage
        </Link>
        <span className="truncate text-xs text-muted-foreground">{plan ? "Claude plan" : "API key"}</span>
      </div>
      {plan && summary.limits.length > 0 ? (
        <PlanLimits limits={summary.limits} small />
      ) : (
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
