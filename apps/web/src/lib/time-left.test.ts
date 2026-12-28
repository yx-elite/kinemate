import { describe, expect, it } from "vitest";
import { approxTime, spentTime, timeLeft } from "./time-left";

describe("approxTime", () => {
  it("always includes 'about' and rounds seconds up to tens", () => {
    expect(approxTime(3)).toBe("about 10 s");
    expect(approxTime(24)).toBe("about 30 s");
    expect(approxTime(51)).toBe("about 60 s");
  });

  it("formats minutes cleanly with 'about'", () => {
    expect(approxTime(90)).toBe("about 2 min");
    expect(approxTime(12 * 60)).toBe("about 12 min");
    expect(approxTime(48 * 60)).toBe("about 48 min");
  });

  it("formats hours and minutes rounded to 5 min so long estimates never look exact", () => {
    expect(approxTime(3600)).toBe("about 1 h");
    expect(approxTime(3600 + 120)).toBe("about 1 h");
    expect(approxTime(5850)).toBe("about 1 h 40 min"); // 97.5 min -> 1 h 40 min
    expect(approxTime(14629)).toBe("about 4 h 5 min"); // 243.8 min -> 4 h 5 min
  });
});

describe("timeLeft", () => {
  it("formats short, medium and multi-hour remaining times", () => {
    expect(timeLeft(2)).toBe("almost done");
    expect(timeLeft(18)).toBe("about 20 s left");
    expect(timeLeft(12 * 60)).toBe("about 12 min left");
    expect(timeLeft(3600)).toBe("about 1 h left");
    expect(timeLeft(5850)).toBe("about 1 h 40 min left");
  });
});

describe("spentTime", () => {
  it("formats exact elapsed seconds, minutes, and hours without 'about'", () => {
    expect(spentTime(0.4)).toBe("1 s");
    expect(spentTime(25)).toBe("25 s");
    expect(spentTime(42 * 60)).toBe("42 min");
    expect(spentTime(70 * 60)).toBe("1 h 10 min");
    expect(spentTime(7200)).toBe("2 h");
  });
});
