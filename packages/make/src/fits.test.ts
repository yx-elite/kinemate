import { describe, expect, it } from "vitest";
import { fitLimits, generalTolerance } from "./fits.ts";

describe("fitLimits", () => {
  // Known values of ISO 286-2, as every table book prints them, in micrometres.
  it.each([
    [40, "H7", 25, 0],
    [25, "H7", 21, 0],
    [12, "H7", 18, 0],
    [100, "H8", 54, 0],
    [40, "g6", -9, -25],
    [20, "h6", 0, -13],
    [20, "f7", -20, -41],
    [30, "k6", 15, 2],
    [10, "m6", 15, 6],
    [25, "n6", 28, 15],
    [50, "p6", 42, 26],
    [35, "d11", -80, -240],
    [25, "js7", 10.5, -10.5],
    [25, "K7", 6, -15],
    [25, "M7", 0, -21],
    [25, "N7", -7, -28],
    [25, "P7", -14, -35],
    [47, "N7", -8, -33],
    [30, "F8", 53, 20],
    [3, "H7", 10, 0],
  ])("knows %f %s", (d, zone, upper, lower) => {
    const found = fitLimits(d, zone);
    expect([found.upper * 1000, found.lower * 1000].map((um) => Number(um.toFixed(3)))).toEqual([upper, lower]);
  });

  it("refuses what its tables don't have, never guesses", () => {
    expect(() => fitLimits(400, "H7")).toThrow(/up to 315 mm/);
    expect(() => fitLimits(40, "H14")).toThrow(/grade 14/);
    expect(() => fitLimits(40, "s6")).toThrow(/zone s6/);
  });
});

describe("generalTolerance", () => {
  it("knows ISO 2768-1", () => {
    expect([2, 20, 100, 300, 800].map((length) => generalTolerance(length, "ISO 2768-mK"))).toEqual([0.1, 0.2, 0.3, 0.5, 0.8]);
    expect(generalTolerance(100, "ISO 2768-fH")).toBe(0.15);
    expect(generalTolerance(100, "ISO 2768-cL")).toBe(0.8);
  });
});
