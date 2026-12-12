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
  const total = tokens.in + tokens.out + tokens.cacheRead + tokens.cacheWrite;
  return total < 1000 ? `${total} tokens` : `${(total / 1000).toFixed(1)}k tokens`;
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
