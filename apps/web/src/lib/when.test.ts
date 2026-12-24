import { setLocale } from "@kinemate/words";
import { afterEach, describe, expect, it } from "vitest";
import { howLong, stretchText, timeText, whenText } from "./when";

// Noon, so "a few hours ago" is still today on this computer's clock.
const now = new Date(2026, 11, 16, 12, 0).getTime();
const at = (...parts: [number, number, number, number?, number?]) => new Date(...parts).toISOString();

afterEach(() => setLocale("en"));

describe("whenText", () => {
  it.each([
    [at(2026, 11, 16, 12, 0), "Just now"],
    [at(2026, 11, 16, 11, 55), "5 min ago"],
    [at(2026, 11, 16, 9, 0), "3 h ago"],
    [at(2026, 11, 15, 23, 0), "Yesterday"],
  ])("says %s as %j", (iso, text) => {
    expect(whenText(iso, now)).toBe(text);
  });

  it("names the day, and the year only when it is not this one", () => {
    expect(whenText(at(2026, 11, 2), now)).toBe("Dec 2");
    expect(whenText(at(2025, 11, 2), now)).toBe("Dec 2, 2025");
    setLocale("en-GB");
    expect(whenText(at(2026, 11, 2), now)).toBe("2 Dec");
  });
});

describe("howLong", () => {
  it.each([
    [0, "less than a minute"],
    [24, "24 min"],
    [60, "1 h"],
    [125, "2 h 5 min"],
  ])("says %i minutes as %j", (minutes, text) => {
    expect(howLong(at(2026, 11, 16, 9, 0), at(2026, 11, 16, 9, minutes))).toBe(text);
  });
});

describe("stretchText", () => {
  it("says both times of a stretch in one day, and only the end of one that began the day before", () => {
    const [from, to] = [at(2026, 11, 16, 8, 42), at(2026, 11, 16, 9, 6)];
    expect(stretchText(from, to)).toMatch(/8:42.*9:06/);
    expect(stretchText(at(2026, 11, 15, 23, 50), to)).toBe(timeText(to));
  });
});
