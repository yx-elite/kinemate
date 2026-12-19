"use client";

import type { UsageStart } from "@kinemate/schema";
import { useEffect, useSyncExternalStore } from "react";
import { chosenKind, useProviderStatus } from "@/components/provider/ai-status";
import { followChosen, newer, offerUsage, readUsage, subscribeUsage, type Usage, usageNow } from "./usage-store";

const EMPTY: Usage = {};

/** Reads again now, even while a read is on its way, and resolves once its own answer is in. */
const refresh = () => readUsage(true);

/**
 * This computer's runs added up, the AI you chose, whether it runs on a plan (`planLimit`), with a saved
 * API key (`withKey`) and with costs the AI said itself (`exactCost`), and that plan as its program
 * reads it, read again every minute while the window is in front and when it comes back, once for
 * every screen that shows it. `plan` is null with an API key or when the program can't answer, and
 * undefined until the first read. `refresh` reads all now. `start` is what the page drew from the
 * helper: it shows until a newer read, and the page drawn again, such as after you change the AI,
 * gives a newer one.
 * When you choose another AI, such as in Settings › AI, it reads again at once, not at the next
 * minute, and keeps the old AI's usage until the new one answers, so nothing goes blank.
 */
export function useUsage(start?: UsageStart) {
  const kept = useSyncExternalStore(subscribeUsage, usageNow, () => EMPTY);
  const { status } = useProviderStatus();
  const chosen = chosenKind(status);

  useEffect(() => offerUsage(start), [start]);

  useEffect(() => {
    if (status) followChosen(chosen);
  }, [status, chosen, kept.provider]);

  return { ...newer(kept, start), refresh };
}
