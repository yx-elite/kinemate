import type { RunCost, RunEnd } from "@kinemate/schema";

/** Seconds as Kinemate shows them: "0.4 s", "12 s", "1:42". */
export function secondsText(seconds: number): string {
  if (seconds < 10) return `${seconds.toFixed(1)} s`;
  if (seconds < 60) return `${Math.round(seconds)} s`;
  const whole = Math.round(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

/** US dollars as Kinemate shows them, such as "$0.31", or "about $0.31" while only estimated. */
export function usdText({ usd, usdExact }: Pick<RunCost, "usd" | "usdExact">): string {
  const text = `$${usd < 0.01 && usd > 0 ? "0.01" : usd.toFixed(2)}`;
  return usdExact ? text : `about ${text}`;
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
  "time-limit": "Stopped at the time limit",
  "plan-limit": "Your Claude plan's usage limit is reached",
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
  "time-limit": "Time limit",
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
