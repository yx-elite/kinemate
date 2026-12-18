"use client";

import { type PlanUsage, type ProviderKind, UsageAccount, UsageSummary } from "@kinemate/schema";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";

/** How often the usage is read again while the window is in front. The helper keeps a read of the plan for a minute. */
const EVERY_MS = 60_000;

type Usage = { summary?: UsageSummary; provider?: ProviderKind | null; planLimit?: boolean; plan?: PlanUsage | null };

/** The newest read, so a page the side panel moves to shows it at once and reads it again behind. */
const kept: Usage = {};

/** Reads both again, keeping the last good read of each when the helper can't answer. */
async function readUsage(): Promise<Usage> {
  const [summary, account] = await Promise.all([
    api.get("usage", UsageSummary).catch(() => kept.summary),
    api.get("usage/account", UsageAccount).catch(() => ({ provider: kept.provider ?? null, planLimit: kept.planLimit ?? false, plan: kept.plan ?? null })),
  ]);
  return Object.assign(kept, { summary, ...account });
}

/**
 * This computer's runs added up, the AI you chose, whether it runs on a plan (`planLimit`), and that
 * plan as its program reads it, read again every minute while the window is in front and when it
 * comes back. `plan` is null with an API key or when the program can't answer, and undefined until
 * the first read. `refresh` reads all now.
 */
export function useUsage(initial?: UsageSummary) {
  const [usage, setUsage] = useState<Usage>({ ...kept, summary: kept.summary ?? initial });
  const refresh = useCallback(async () => setUsage({ ...(await readUsage()) }), []);

  useEffect(() => {
    let live = true;
    const read = () => readUsage().then((next) => live && setUsage({ ...next }));
    void read();
    const timer = setInterval(() => document.visibilityState === "visible" && void read(), EVERY_MS);
    window.addEventListener("focus", read);
    return () => {
      live = false;
      clearInterval(timer);
      window.removeEventListener("focus", read);
    };
  }, []);

  return { ...usage, refresh };
}
