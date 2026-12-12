import type { Tokens } from "@kinemate/schema";

/**
 * List prices in US dollars per million tokens, for the live estimate while a run goes on. Claude
 * Code's own `total_cost_usd` replaces it at the end. Cache writes are Claude Code's one-hour
 * writes, at twice the input price. Checked against a real run: 20 in, 6,313 out, 120,172 cache
 * reads and 22,668 cache writes on Opus 5.5 cost $0.3317184, as Claude Code said.
 */
const PRICES: Record<string, { in: number; out: number; cacheRead: number; cacheWrite: number }> = {
  fable: { in: 8, out: 40, cacheRead: 0.2, cacheWrite: 16 },
  opus: { in: 4, out: 20, cacheRead: 0.2, cacheWrite: 8 },
  sonnet: { in: 2, out: 10, cacheRead: 0.1, cacheWrite: 4 },
  haiku: { in: 0.1, out: 0.5, cacheRead: 0.01, cacheWrite: 0.2 },
};

/** The estimate for tokens by model, such as "claude-opus-5-5". A model it doesn't know is priced as Opus. */
export function estimateUsd(byModel: ReadonlyMap<string, Tokens>): number {
  let usd = 0;
  for (const [model, tokens] of byModel) {
    const price = PRICES[Object.keys(PRICES).find((family) => model.includes(family)) ?? "opus"];
    usd += tokens.in * price.in + tokens.out * price.out + tokens.cacheRead * price.cacheRead + tokens.cacheWrite * price.cacheWrite;
  }
  return usd / 1_000_000;
}

/** Tokens added together. */
export function sumTokens(all: Iterable<Tokens>): Tokens {
  const sum = { in: 0, out: 0, cacheRead: 0, cacheWrite: 0 };
  for (const tokens of all) {
    sum.in += tokens.in;
    sum.out += tokens.out;
    sum.cacheRead += tokens.cacheRead;
    sum.cacheWrite += tokens.cacheWrite;
  }
  return sum;
}
