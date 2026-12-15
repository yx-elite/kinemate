import { describe, expect, it } from "vitest";
import { distance, hexToHsl, hslToHex, isHex } from "./colour-space";

describe("colour space", () => {
  it("turns hue, saturation and lightness into #rrggbb and back", () => {
    expect(hslToHex({ h: 0, s: 1, l: 0.5 })).toBe("#ff0000");
    expect(hslToHex({ h: 120, s: 1, l: 0.25 })).toBe("#008000");
    expect(hslToHex({ h: 0, s: 0, l: 1 })).toBe("#ffffff");
    for (const hex of ["#e6801f", "#335494", "#2e2e30", "#f5cc1a"]) expect(distance(hslToHex(hexToHsl(hex)), hex)).toBeLessThan(2);
  });

  it("knows a colour written as #rrggbb", () => {
    expect(isHex("#C02040")).toBe(true);
    expect(isHex("c02040")).toBe(false);
    expect(isHex("#c0204")).toBe(false);
  });
});
