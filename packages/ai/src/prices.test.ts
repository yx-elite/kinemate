import { describe, expect, it } from "vitest";
import { answeredWords, estimatedCost, estimateUsd, priceOf } from "./prices.ts";

const tokens = (input: number, out: number, cacheRead = 0, cacheWrite = 0) => ({ in: input, out, cacheRead, cacheWrite });

describe("the price table", () => {
  it("knows a model by its name, with its service in front or another ending behind", () => {
    expect(priceOf("gpt-5.5")).toEqual({ in: 5, out: 30, cacheRead: 0.5 });
    expect(priceOf("openai/gpt-5.5")).toEqual(priceOf("gpt-5.5"));
    expect(priceOf("models/Gemini-4-Neon")).toEqual(priceOf("gemini-4-neon"));
    expect(priceOf("gpt-5.5-2026-11-01")).toEqual(priceOf("gpt-5.5"));
    // The longest name it starts with.
    expect(priceOf("gpt-5.4-pro-2026-03-01")).toEqual(priceOf("gpt-5.4-pro"));
    expect(priceOf("gemini-3.1-pro-preview-customtools")).toEqual(priceOf("gemini-3.1-pro-preview"));
  });

  it("never prices a pro model as the plain one: it costs 6 to 12 times as much", () => {
    expect(priceOf("gpt-5.2-pro")).toEqual({ in: 21, out: 168, cacheRead: 21 });
    expect(priceOf("openai/gpt-5.2-pro-2025-12-11")).toEqual(priceOf("gpt-5.2-pro"));
    // OpenAI says no price for these, so Kinemate doesn't know one either.
    expect(priceOf("gpt-6-sol-pro")).toBeUndefined();
    expect(priceOf("gpt-6.2-astra-pro-2026-12-01")).toBeUndefined();
  });

  it("knows no model it doesn't list, or the start of a longer name", () => {
    expect(priceOf("claude-opus-5-5")).toBeUndefined();
    expect(priceOf("gpt-5")).toBeUndefined();
    expect(priceOf("gpt-5.55")).toBeUndefined();
    expect(priceOf("")).toBeUndefined();
  });

  it("estimates input, output and cache reads, with cache writes as input", () => {
    // gpt-6.2-sol: $2 in, $10 out, $0.10 cache reads per million.
    expect(estimateUsd(new Map([["gpt-6.2-sol", tokens(1_000_000, 100_000, 2_000_000, 500_000)]]))).toBeCloseTo(2 + 1 + 0.2 + 1, 10);
    expect(estimateUsd(new Map([["gpt-6.2-sol", tokens(1_000_000, 0)], ["gemini-4-neon", tokens(0, 1_000_000)]]))).toBeCloseTo(2 + 15, 10);
  });

  it("gives no estimate when a model with tokens has no price, and ignores one without tokens", () => {
    expect(estimateUsd(new Map([["gpt-6.2-sol", tokens(10, 10)], ["mystery", tokens(1, 0)]]))).toBeUndefined();
    expect(estimateUsd(new Map([["mystery", tokens(0, 0)]]))).toBe(0);
    expect(estimateUsd(new Map())).toBe(0);
  });

  it("says a cost is unknown rather than 0 when a model has no price", () => {
    expect(estimatedCost(new Map([["mystery", tokens(5, 5)]]), tokens(5, 5))).toEqual({ tokens: tokens(5, 5), usd: 0, usdExact: false, unpriced: true });
    expect(estimatedCost(new Map([["gpt-6.2-sol", tokens(1_000_000, 0)]]), tokens(1_000_000, 0))).toEqual({ tokens: tokens(1_000_000, 0), usd: 2, usdExact: false });
  });
});

describe("the test question's words", () => {
  it("say the seconds and the cost the program said", () => {
    expect(answeredWords(2.21, { usd: 0.00012 })).toBe("Answered in 2.2 s · US $0.0001");
  });

  it("say about what it cost when Kinemate estimated it from the tokens", () => {
    // gpt-6.2-sol: 100 in at $2 and 20 out at $10 per million.
    expect(answeredWords(1.04, { model: "gpt-6.2-sol", tokens: tokens(100, 20) })).toBe("Answered in 1.0 s · about US $0.0004");
  });

  it("say only the seconds when neither the cost nor the price is known", () => {
    expect(answeredWords(3, { model: "mystery", tokens: tokens(100, 20) })).toBe("Answered in 3.0 s");
    expect(answeredWords(3, { tokens: tokens(100, 20) })).toBe("Answered in 3.0 s");
    expect(answeredWords(3, { model: "gpt-6.2-sol", tokens: tokens(0, 0) })).toBe("Answered in 3.0 s");
    expect(answeredWords(3)).toBe("Answered in 3.0 s");
  });
});
