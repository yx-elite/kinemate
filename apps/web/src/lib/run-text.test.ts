import { setLocale } from "@kinemate/words";
import { afterEach, expect, test } from "vitest";
import { costNote, countText, modelName, secondsText, tokensText, totalUsdText, usdText } from "./run-text";

afterEach(() => setLocale("en"));

test("seconds, US dollars and tokens read the way Kinemate shows them", () => {
  expect([0.42, 12.4, 102].map(secondsText)).toEqual(["0.4 s", "12 s", "1:42"]);
  expect(usdText({ usd: 0.314, usdExact: true })).toBe("$0.31");
  expect(usdText({ usd: 0.004, usdExact: false })).toBe("about $0.01");
  expect(tokensText({ tokens: { in: 200, out: 500, cacheRead: 2000, cacheWrite: 0 } })).toBe("2.7k tokens");
  expect(tokensText({ tokens: { in: 12, out: 30, cacheRead: 0, cacheWrite: 0 } })).toBe("42 tokens");
});

test("counts and prices are written the way their reader does, a dollar always with its short sign", () => {
  expect([980, 12_400, 12_000, 4_800_000].map(countText)).toEqual(["980", "12.4k", "12k", "4.8M"]);
  setLocale("en-GB");
  expect(usdText({ usd: 1200, usdExact: true })).toBe("$1,200.00");
  setLocale("zh-CN");
  expect([countText(12_400), usdText({ usd: 0.5, usdExact: true })]).toEqual(["1.2万", "$0.50"]);
});

test("a Claude model's short name", () => {
  expect(modelName("claude-opus-5-5")).toBe("Opus 5.5");
  expect(modelName("claude-haiku-5-5-20261201")).toBe("Haiku 5.5");
  expect(modelName("something-else")).toBe("something-else");
});

test("a cost Kinemate has no price for reads as unknown, never as $0", () => {
  expect(usdText({ usd: 0, usdExact: false, unpriced: true })).toBe("Cost unknown");
});

test("runs added up say whether their cost is what each AI said, estimated, or partly unknown", () => {
  const total = (estimated: number, unpriced: number) => ({ runs: 4, usd: 1.2, estimated, unpriced });
  expect([totalUsdText(total(0, 0)), costNote(total(0, 0))]).toEqual(["$1.20", "As reported by each AI, at API prices"]);
  expect([totalUsdText(total(4, 0)), costNote(total(4, 0))]).toEqual(["about $1.20", "Estimated from the tokens"]);
  expect([totalUsdText(total(1, 0)), costNote(total(1, 0))]).toEqual(["about $1.20", "Partly estimated from the tokens"]);
  expect([totalUsdText(total(0, 1)), costNote(total(0, 1))]).toEqual(["about $1.20", "1 run with no price, not counted"]);
  expect([totalUsdText({ runs: 2, usd: 0, estimated: 0, unpriced: 2 }), costNote({ runs: 2, estimated: 0, unpriced: 2 })]).toEqual(["Cost unknown", "2 runs with no price, not counted"]);
  expect([totalUsdText({ runs: 0, usd: 0, estimated: 0, unpriced: 0 }), costNote({ runs: 0, estimated: 0, unpriced: 0 })]).toEqual(["$0.00", "No runs yet"]);
});
