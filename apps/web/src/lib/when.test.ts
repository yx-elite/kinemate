import { describe, expect, it } from "vitest";
import { whenText } from "./when";

// Noon, so "a few hours ago" is still today on this computer's clock.
const now = new Date(2026, 11, 16, 12, 0).getTime();
const at = (...parts: [number, number, number, number?, number?]) => new Date(...parts).toISOString();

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
    expect(whenText(at(2026, 11, 2), now)).toBe(new Date(2026, 11, 2).toLocaleDateString(undefined, { month: "short", day: "numeric" }));
    expect(whenText(at(2025, 11, 2), now)).toContain("2025");
  });
});
