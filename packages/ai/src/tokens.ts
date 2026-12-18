import type { Tokens } from "@kinemate/schema";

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
