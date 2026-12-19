import { ChosenUsage, type PlanUsage, type ProviderKind, UsageAccount, type UsageStart, type UsageSummary } from "@kinemate/schema";
import { api } from "@/lib/api";

/** How often the usage is read again while the window is in front. The helper keeps a read of the plan for a minute. */
const EVERY_MS = 60_000;

/**
 * `at` is when the read started, by this computer's clock, so a newer read can take its place. `order`
 * numbers this page's own reads, which may start in the same millisecond; what the helper drew the page with has none.
 */
export type Usage = { summary?: UsageSummary; provider?: ProviderKind | null; planLimit?: boolean; plan?: PlanUsage | null; withKey?: boolean; exactCost?: boolean; at?: number; order?: number };

/**
 * One copy of the usage for every screen, such as the side panel and the Settings cards: one read
 * on its way at a time, and one timer that reads it again every minute while any screen shows it.
 */
const store = {
  usage: {} as Usage,
  listeners: new Set<() => void>(),
  /** The number of the newest read. */
  newest: 0,
  /** The read on its way, and when it started. */
  reading: null as { number: number; at: number; done: Promise<void> } | null,
  /** The AI the usage was last read again for, so an answer that still names another AI never reads in a loop. */
  askedFor: undefined as ProviderKind | null | undefined,
};

/** The usage as last read. */
export const usageNow = (): Usage => store.usage;

function publish(usage: Usage) {
  store.usage = usage;
  for (const listener of store.listeners) listener();
}

/**
 * Reads both again, keeping the last good read of both when the helper can't answer either. A screen that
 * asks while a read is on its way shares it, unless `fresh`: then a new read starts, because the one
 * on its way may have been asked before something changed, such as the AI you use. Resolves once
 * its own answer is in.
 */
export function readUsage(fresh = false): Promise<void> {
  if (store.reading && !fresh) return store.reading.done;
  const number = ++store.newest;
  const at = Date.now();
  const done = readBoth(number, at)
    .then((usage) => {
      const next = usage && taken(usage, store.usage);
      if (next) publish(next);
    })
    .finally(() => {
      if (store.reading?.number === number) store.reading = null;
    });
  store.reading = { number, at, done };
  return done;
}

/**
 * Both reads, or null when either failed: the summary and the AI it belongs to only go together, so
 * just after a switch the old AI's runs never show under the new AI's name. Each read names its AI:
 * when a switch landed between the two, both are read once more, and a pair that still differs is dropped.
 */
async function readBoth(order: number, at: number, again = true): Promise<Usage | null> {
  try {
    const [{ provider, ...summary }, account] = await Promise.all([api.get("usage", ChosenUsage), api.get("usage/account", UsageAccount)]);
    if (provider !== account.provider) return again ? readBoth(order, at, false) : null;
    return { summary, ...account, at, order };
  } catch {
    return null;
  }
}

/**
 * What to show once `read` answered over `kept`. A read that answered after a newer one is dropped,
 * except that one of the same AI still brings its plan when the newer one has none, as the page's own
 * read never does: then only the plan is taken, and the newer summary stays.
 */
function taken(read: Usage, kept: Usage): Usage | null {
  const older = kept.order !== undefined ? read.order! < kept.order : kept.at !== undefined && read.at! < kept.at;
  if (!older) return read;
  return read.provider === kept.provider && kept.plan === undefined ? { ...kept, plan: read.plan } : null;
}

/** Reads again at once when the AI you use is not the one the usage was read for: once for each AI, so it never reads in a loop. */
export function followChosen(chosen: ProviderKind | null) {
  const { provider } = store.usage;
  if (provider === undefined || chosen === provider || store.askedFor === chosen) return;
  store.askedFor = chosen;
  void readUsage(true);
}

const readNow = () => void readUsage();
const readIfShown = () => document.visibilityState === "visible" && readNow();
let timer: ReturnType<typeof setInterval> | undefined;

/** The first screen that shows the usage starts the timer; the last to go stops it. Each one reads at once, sharing a read on its way. */
export function subscribeUsage(listener: () => void) {
  store.listeners.add(listener);
  if (store.listeners.size === 1) {
    timer = setInterval(readIfShown, EVERY_MS);
    window.addEventListener("focus", readNow);
  }
  readNow();
  return () => {
    store.listeners.delete(listener);
    if (store.listeners.size > 0) return;
    clearInterval(timer);
    window.removeEventListener("focus", readNow);
  };
}

/**
 * The newer of `kept` and `start`, the read the page drew from the helper, such as after the page
 * was read again. The kept plan only stays with the same AI: only its program can read it.
 */
export function newer(kept: Usage, start?: UsageStart): Usage {
  if (!start || (kept.at !== undefined && kept.at >= start.at)) return kept;
  return { ...start, plan: kept.provider === start.provider ? kept.plan : undefined };
}

/**
 * Takes in the page's own read when it is newer, so every screen shows it. It has no plan, so when it
 * names an AI on a plan whose plan isn't read yet, such as the one you just switched to, that is read
 * now. A read that started after the page's own, such as the one the page's first screen started,
 * already reads the AI the page drew, so it waits for that one instead of reading twice.
 */
export function offerUsage(start?: UsageStart) {
  const next = newer(store.usage, start);
  if (next === store.usage || !start) return;
  publish(next);
  const onItsWay = store.reading && store.reading.at >= start.at;
  if (next.planLimit && next.plan === undefined && !onItsWay) void readUsage(true);
}
