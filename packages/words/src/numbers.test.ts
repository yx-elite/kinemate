import { afterEach, describe, expect, it } from "vitest";
import { setLocale } from "./locale.ts";
import { dateText, numberText } from "./numbers.ts";

afterEach(() => setLocale("en"));

describe("numberText", () => {
  it("writes a number the way its reader does, and follows a new locale at once", () => {
    setLocale("en-GB");
    expect(numberText(1234.56, 1)).toBe("1,234.6");
    setLocale("de-DE");
    expect(numberText(1234.56, 1)).toBe("1.234,6");
  });

  it("shows only the decimals a number has, up to the most you allow, and never -0", () => {
    expect(numberText(12, 2)).toBe("12");
    expect(numberText(12.345, 2)).toBe("12.35");
    expect(numberText(12.5)).toBe("13");
    expect(numberText(-0.04, 1)).toBe("0");
    expect(numberText(-0.05, 1)).toBe("-0.1");
  });

  it("takes the options of a kind of number, such as a percentage", () => {
    expect(numberText(0.404, 0, { style: "percent" })).toBe("40%");
    expect(numberText(2, 1, { minimumFractionDigits: 1 })).toBe("2.0");
  });
});

describe("dateText", () => {
  it("writes a date the way its reader does, from a saved one too", () => {
    const day = { day: "numeric", month: "long", timeZone: "UTC" } as const;
    setLocale("en-GB");
    expect(dateText("2026-12-24T09:00:00.000Z", day)).toBe("24 December");
    setLocale("en-US");
    expect(dateText(new Date("2026-12-24T09:00:00.000Z"), day)).toBe("December 24");
    setLocale("zh-CN");
    expect(dateText("2026-12-24T09:00:00.000Z", day)).toBe("12月24日");
  });
});
