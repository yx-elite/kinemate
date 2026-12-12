import { expect, test } from "vitest";
import { modelName, secondsText, tokensText, usdText } from "./run-text";

test("seconds, US dollars and tokens read the way Kinemate shows them", () => {
  expect([0.42, 12.4, 102].map(secondsText)).toEqual(["0.4 s", "12 s", "1:42"]);
  expect(usdText({ usd: 0.314, usdExact: true })).toBe("$0.31");
  expect(usdText({ usd: 0.004, usdExact: false })).toBe("about $0.01");
  expect(tokensText({ tokens: { in: 200, out: 500, cacheRead: 2000, cacheWrite: 0 } })).toBe("2.7k tokens");
  expect(tokensText({ tokens: { in: 12, out: 30, cacheRead: 0, cacheWrite: 0 } })).toBe("42 tokens");
});

test("a Claude model's short name", () => {
  expect(modelName("claude-opus-5-5")).toBe("Opus 5.5");
  expect(modelName("claude-haiku-5-5-20261201")).toBe("Haiku 5.5");
  expect(modelName("something-else")).toBe("something-else");
});
