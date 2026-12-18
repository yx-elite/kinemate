import { describe, expect, it } from "vitest";
import { estimateUsd, priceOf } from "./prices.ts";

const tokens = (input: number, out: number, cacheRead = 0, cacheWrite = 0) => ({ in: input, out, cacheRead, cacheWrite });

describe("the price table", () => {
  it("knows a model by its name, with its service in front or another ending behind", () => {
    expect(priceOf("gpt-5.5")).toEqual({ in: 5, out: 30, cacheRead: 0.5 });
    expect(priceOf("openai/gpt-5.5")).toEqual(priceOf("gpt-5.5"));
    expect(priceOf("models/Gemini-4-Neon")).toEqual(priceOf("gemini-4-neon"));
    expect(priceOf("gpt-5.5-2026-11-01")).toEqual(priceOf("gpt-5.5"));
    // The longest name it starts with: a pro model is never priced as the plain one.
    expect(priceOf("gpt-5.4-pro-2026-03-01")).toEqual(priceOf("gpt-5.4-pro"));
    expect(priceOf("gemini-3.1-pro-preview-customtools")).toEqual(priceOf("gemini-3.1-pro-preview"));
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
});
