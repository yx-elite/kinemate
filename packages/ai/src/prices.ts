import type { RunCost, Tokens } from "@kinemate/schema";
import { numberText, t } from "@kinemate/words";

type Price = { in: number; out: number; cacheRead: number };

/**
 * List prices of the common OpenAI and Gemini models, in US dollars per million tokens: input, output
 * (thinking included) and cache reads. Kinemate estimates a run's cost from its tokens with them,
 * for a program that says no price (Codex, Gemini CLI and Antigravity on an API key), so the spending
 * limit can still stop a run. An estimate is never exact (`usdExact: false`). Cache writes are priced
 * as input. Standard tier, for prompts up to 200,000 tokens.
 *
 * Checked on 2026-12-18, and the pro models again on 2027-01-01, against:
 * - https://developers.openai.com/api/docs/pricing
 * - https://aistudio.google.com/docs/pricing
 *
 * Gemini 3.6 and 3.8 Flash cost less until 2026-12-31: their prices here are those from 2027-01-01,
 * so an estimate errs on the high side. Check the pages again and change the date when you edit it.
 */
const PRICES: Readonly<Record<string, Price>> = {
  // OpenAI. A model with no cached price is priced at its input price for cache reads.
  "gpt-6.3-astra": { in: 8, out: 40, cacheRead: 0.4 },
  "gpt-6.2-astra": { in: 8, out: 40, cacheRead: 0.4 },
  "gpt-6.2-sol": { in: 2, out: 10, cacheRead: 0.1 },
  "gpt-6.1-sol": { in: 2, out: 10, cacheRead: 0.1 },
  "gpt-6.1-terra": { in: 1, out: 5, cacheRead: 0.05 },
  "gpt-6-astra": { in: 10, out: 50, cacheRead: 1 },
  "gpt-6-sol": { in: 2, out: 10, cacheRead: 0.2 },
  "gpt-6-luna": { in: 0.1, out: 0.5, cacheRead: 0.01 },
  "gpt-5.6-sol": { in: 5, out: 30, cacheRead: 0.5 },
  "gpt-5.6-terra": { in: 2, out: 12, cacheRead: 0.2 },
  "gpt-5.6-luna": { in: 0.2, out: 1.2, cacheRead: 0.02 },
  "gpt-5.5": { in: 5, out: 30, cacheRead: 0.5 },
  "gpt-5.5-pro": { in: 30, out: 180, cacheRead: 30 },
  "gpt-5.4": { in: 2.5, out: 15, cacheRead: 0.25 },
  "gpt-5.4-pro": { in: 30, out: 180, cacheRead: 30 },
  "gpt-5.4-mini": { in: 0.75, out: 4.5, cacheRead: 0.075 },
  "gpt-5.4-nano": { in: 0.2, out: 1.25, cacheRead: 0.02 },
  "gpt-5.2": { in: 1.75, out: 14, cacheRead: 0.175 },
  "gpt-5.2-pro": { in: 21, out: 168, cacheRead: 21 },
  "gpt-5.1": { in: 1.25, out: 10, cacheRead: 0.125 },
  "gpt-4.1": { in: 2, out: 8, cacheRead: 0.5 },
  "gpt-4.1-mini": { in: 0.4, out: 1.6, cacheRead: 0.1 },
  // Gemini.
  "gemini-4-carbon": { in: 4, out: 20, cacheRead: 0.2 },
  "gemini-4-neon": { in: 3, out: 15, cacheRead: 0.15 },
  "gemini-4-hydrogen": { in: 1.5, out: 7.5, cacheRead: 0.075 },
  "gemini-3.8-flash": { in: 1.5, out: 7.5, cacheRead: 0.15 },
  "gemini-3.6-flash": { in: 1.5, out: 7.5, cacheRead: 0.15 },
  "gemini-3.5-flash-lite": { in: 0.3, out: 2.5, cacheRead: 0.03 },
  "gemini-3.1-pro-preview": { in: 2, out: 12, cacheRead: 0.2 },
  "gemini-3.1-pro": { in: 2, out: 12, cacheRead: 0.2 },
  "gemini-3.1-flash-lite": { in: 0.25, out: 1.5, cacheRead: 0.025 },
  "gemini-3-flash-preview": { in: 0.5, out: 3, cacheRead: 0.05 },
  "gemini-2.5-flash-lite": { in: 0.1, out: 0.4, cacheRead: 0.01 },
};

/**
 * The price of a model, or undefined for one not in the table. A name may carry its service in front
 * ("openai/gpt-5.5", "models/gemini-4-neon") and a dated or other ending behind ("gpt-5.5-2026-11-01"):
 * the longest name in the table it starts with counts. But a pro model costs 6 to 12 times as much as the plain one, so one that is
 * not in the table has no price rather than that of the plain one.
 */
export function priceOf(model: string): Price | undefined {
  const name = model.trim().toLowerCase().split("/").at(-1) ?? "";
  if (PRICES[name]) return PRICES[name];
  const known = Object.keys(PRICES)
    .filter((key) => name.startsWith(`${key}-`))
    .sort((a, b) => b.length - a.length)[0];
  return known && !/^pro(-|$)/.test(name.slice(known.length + 1)) ? PRICES[known] : undefined;
}

/** The estimated cost of tokens by model, in US dollars, or undefined when a model with tokens is not in the table. */
export function estimateUsd(byModel: ReadonlyMap<string, Tokens>): number | undefined {
  let usd = 0;
  for (const [model, tokens] of byModel) {
    if (tokens.in + tokens.out + tokens.cacheRead + tokens.cacheWrite === 0) continue;
    const price = priceOf(model);
    if (!price) return undefined;
    usd += (tokens.in + tokens.cacheWrite) * price.in + tokens.out * price.out + tokens.cacheRead * price.cacheRead;
  }
  return usd / 1_000_000;
}

/**
 * The cost of tokens by model as Kinemate estimates it: never exact, and unknown (`unpriced`) when a
 * model with tokens is not in the table, rather than a cost of 0.
 */
export function estimatedCost(byModel: ReadonlyMap<string, Tokens>, tokens: Tokens): RunCost {
  const usd = estimateUsd(byModel);
  return usd === undefined ? { tokens, usd: 0, usdExact: false, unpriced: true } : { tokens, usd, usdExact: false };
}

/**
 * What the test question tick says once it was answered, the same for every AI: the seconds, and the
 * cost. "US $0.0001" when the program said it, "about US $0.0003" when Kinemate estimated it from
 * the tokens and the model, and only the seconds when neither the cost nor the price is known.
 * `cost` is what the program said in US dollars, or the tokens of the model that answered.
 */
export function answeredWords(seconds: number, cost?: { usd: number } | { model?: string; tokens: Tokens }): string {
  const took = secondsWords(seconds);
  const dollars = (usd: number) => numberText(usd, 4, { minimumFractionDigits: 4 });
  if (!cost) return t("ai.passed.answered", { seconds: took });
  if ("usd" in cost) return t("ai.passed.answeredFor", { seconds: took, usd: dollars(cost.usd) });
  const estimate = estimatedCost(new Map([[cost.model ?? "", cost.tokens]]), cost.tokens);
  const counted = cost.tokens.in + cost.tokens.out + cost.tokens.cacheRead + cost.tokens.cacheWrite;
  if (estimate.unpriced || counted === 0) return t("ai.passed.answered", { seconds: took });
  return t("ai.passed.answeredForAbout", { seconds: took, usd: dollars(estimate.usd) });
}

/** How long an answer took, with one decimal: "2.0". */
export const secondsWords = (seconds: number) => numberText(seconds, 1, { minimumFractionDigits: 1 });
