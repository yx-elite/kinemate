import type { RunCost, RunEnd, UsageTotal } from "@kinemate/schema";
import { AGENT } from "./agent";

/** Seconds as Kinemate shows them: "0.4 s", "12 s", "1:42". */
export function secondsText(seconds: number): string {
  if (seconds < 10) return `${seconds.toFixed(1)} s`;
  if (seconds < 60) return `${Math.round(seconds)} s`;
  const whole = Math.round(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

/** US dollars as Kinemate shows them, such as "$0.31", "about $0.31" while only estimated, or "Cost unknown" when Kinemate has no price for the model. */
export function usdText({ usd, usdExact, unpriced }: Pick<RunCost, "usd" | "usdExact" | "unpriced">): string {
  if (unpriced) return "Cost unknown";
  const text = `$${usd < 0.01 && usd > 0 ? "0.01" : usd.toFixed(2)}`;
  return usdExact ? text : `about ${text}`;
}

/**
 * What runs added up cost: "$1.20" when every AI said its own cost, "about $1.20" when some are
 * Kinemate's estimate or have no price, and "Cost unknown" when none has a price.
 */
export function totalUsdText(total: Pick<UsageTotal, "runs" | "usd" | "estimated" | "unpriced">): string {
  if (total.runs > 0 && total.unpriced === total.runs) return "Cost unknown";
  return usdText({ usd: total.usd, usdExact: total.estimated + total.unpriced === 0 });
}

/** In a few words, how sure the cost of runs added up is, such as "Estimated from the tokens" or "2 runs with no price". */
export function costNote(total: Pick<UsageTotal, "runs" | "estimated" | "unpriced">): string {
  if (total.unpriced > 0) return `${countOf(total.unpriced, "run")} with no price, not counted`;
  if (total.estimated === 0) return total.runs > 0 ? "As each AI said, at API prices" : "No runs yet";
  return total.estimated === total.runs ? "Estimated from the tokens" : "Partly estimated from the tokens";
}

/** Tokens as Kinemate shows them, such as "12.4k tokens". Cache reads count, as they take room too. */
export function tokensText({ tokens }: Pick<RunCost, "tokens">): string {
  return `${countText(tokens.in + tokens.out + tokens.cacheRead + tokens.cacheWrite)} tokens`;
}

/** How a run ended, in plain words. */
export const END_WORDS: Record<RunEnd, string> = {
  done: "Done",
  stopped: "You stopped it",
  "spending-limit": "Stopped at the spending limit",
  "time-limit": `Stopped: ${AGENT} did nothing for 10 minutes`,
  "plan-limit": "Your plan's usage limit is reached",
  "lock-lost": "Stopped: this window doesn't build the module any more",
  failed: "Something went wrong",
  "app-closed": "Stopped when Kinemate closed",
};

/** A Claude model's short name, such as "Opus 5.5" for "claude-opus-5-5". Another name stays as it is. */
export function modelName(model: string): string {
  const parts = /^claude-([a-z]+)-(\d+)-(\d+)/.exec(model);
  return parts ? `${parts[1][0].toUpperCase()}${parts[1].slice(1)} ${parts[2]}.${parts[3]}` : model;
}

/** How a run ended, in a word or two, for a table. */
export const END_SHORT: Record<RunEnd, string> = {
  done: "Done",
  stopped: "Stopped by you",
  "spending-limit": "Spending limit",
  "time-limit": "Went quiet",
  "plan-limit": "Plan limit",
  "lock-lost": "Lock lost",
  failed: "Failed",
  "app-closed": "Kinemate closed",
};

/** A count with its word, such as "1 step", "4 steps" or "1,200 parts": `many` is the word for more than one, `one` with an "s" unless you name it. */
export function countOf(count: number, one: string, many = `${one}s`): string {
  return `${count.toLocaleString("en")} ${count === 1 ? one : many}`;
}

/** A count in short, such as "980", "12.4k" or "4.8M". */
export function countText(count: number): string {
  if (count < 1000) return String(count);
  if (count < 1_000_000) return `${(count / 1000).toFixed(1)}k`;
  return `${(count / 1_000_000).toFixed(1)}M`;
}
