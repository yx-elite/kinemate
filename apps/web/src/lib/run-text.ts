import type { RunCost, RunEnd, UsageTotal } from "@kinemate/schema";
import { numberText, t } from "@kinemate/words";

/** Seconds as Kinemate shows them: "0.4 s", "12 s", "1:42". */
export function secondsText(seconds: number): string {
  if (seconds < 10) return t("when.seconds", { seconds: numberText(seconds, 1, { minimumFractionDigits: 1 }) });
  if (seconds < 60) return t("when.seconds", { seconds: Math.round(seconds) });
  const whole = Math.round(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

/** A price in US dollars, such as "$0.31", with the short sign wherever its reader is. */
export const dollars = (usd: number) => numberText(usd, 2, { style: "currency", currency: "USD", currencyDisplay: "narrowSymbol" });

/** US dollars as Kinemate shows them, such as "$0.31", "about $0.31" while only estimated, or "Cost unknown" when Kinemate has no price for the model. */
export function usdText({ usd, usdExact, unpriced }: Pick<RunCost, "usd" | "usdExact" | "unpriced">): string {
  if (unpriced) return t("runs.cost.unknown");
  const text = dollars(usd < 0.01 && usd > 0 ? 0.01 : usd);
  return usdExact ? text : t("runs.cost.about", { usd: text });
}

/**
 * What runs added up cost: "$1.20" when every AI said its own cost, "about $1.20" when some are
 * Kinemate's estimate or have no price, and "Cost unknown" when none has a price.
 */
export function totalUsdText(total: Pick<UsageTotal, "runs" | "usd" | "estimated" | "unpriced">): string {
  if (total.runs > 0 && total.unpriced === total.runs) return t("runs.cost.unknown");
  return usdText({ usd: total.usd, usdExact: total.estimated + total.unpriced === 0 });
}

/** In a few words, how sure the cost of runs added up is, such as "Estimated from the tokens" or "2 runs with no price". */
export function costNote(total: Pick<UsageTotal, "runs" | "estimated" | "unpriced">): string {
  if (total.unpriced > 0) return t("runs.cost.unpriced", { count: total.unpriced });
  if (total.estimated === 0) return t(total.runs > 0 ? "runs.cost.asSaid" : "runs.cost.none");
  return t(total.estimated === total.runs ? "runs.cost.estimated" : "runs.cost.partly");
}

/** Tokens as Kinemate shows them, such as "12.4k tokens". Cache reads count, as they take room too. */
export function tokensText({ tokens }: Pick<RunCost, "tokens">): string {
  const count = tokens.in + tokens.out + tokens.cacheRead + tokens.cacheWrite;
  return t("counts.tokens", { count, tokens: countText(count) });
}

/** How a run ended, in plain words. */
export const endText = (end: RunEnd) => t(`runs.end.${end}`);

/** A Claude model's short name, such as "Opus 5.5" for "claude-opus-5-5". Another name stays as it is. */
export function modelName(model: string): string {
  const parts = /^claude-([a-z]+)-(\d+)-(\d+)/.exec(model);
  return parts ? `${parts[1][0].toUpperCase()}${parts[1].slice(1)} ${parts[2]}.${parts[3]}` : model;
}

/** How a run ended, in a word or two, for a table. */
export const endShort = (end: RunEnd) => t(`runs.endShort.${end}`);

/** A count in short, such as "980", "12.4k" or "4.8M". */
export const countText = (count: number) => numberText(count, 1, { notation: "compact" }).replace("K", "k");
