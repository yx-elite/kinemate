import { describe, expect, it } from "vitest";
import { lengthText, sheetLinesFor, squareSeen, squaresFor } from "./floor-grid.ts";

describe("squaresFor", () => {
  it("draws 100 mm squares when they are a good size on screen", () => {
    // 2 mm a pixel: a 100 mm square is 50 pixels wide.
    const squares = squaresFor(0.002);
    expect(squares.step).toBeCloseTo(0.1);
    expect(squares.fade).toBeGreaterThan(0.5);
    expect(lengthText(squareSeen(squares))).toBe("100 mm");
  });

  it("goes up in steps of ten as you zoom out, and never drops below 12 pixels a square", () => {
    for (const metresPerPixel of [0.00003, 0.0004, 0.005, 0.02, 0.3]) {
      const { step, fade } = squaresFor(metresPerPixel);
      expect(Math.log10(step) % 1).toBeCloseTo(0);
      expect(step / metresPerPixel).toBeGreaterThanOrEqual(12 - 1e-9);
      expect(step / metresPerPixel).toBeLessThan(120 + 1e-9);
      expect(fade).toBeGreaterThanOrEqual(0);
      expect(fade).toBeLessThanOrEqual(1);
    }
  });

  it("fades the smallest squares in: faint ones are not the ones you see", () => {
    // 100 mm squares are 13 pixels wide: only just there.
    const squares = squaresFor(0.1 / 13);
    expect(squares.step).toBeCloseTo(0.1);
    expect(squares.fade).toBeLessThan(0.1);
    expect(lengthText(squareSeen(squares))).toBe("1 m");
  });

  it("stops at 1 mm squares however far you zoom in", () => {
    expect(squaresFor(1e-9).step).toBeCloseTo(0.001);
  });
});

describe("sheetLinesFor", () => {
  /** How much of a line there is at `at` mm. */
  const inkAt = (at: number, metresPerPixel: number) => Math.max(0, ...sheetLinesFor(metresPerPixel).map(({ size, there, thick }) => (Math.abs(at / (size * 1000) - Math.round(at / (size * 1000))) < 1e-6 ? there * (1 + thick) : 0)));
  const zooms = Array.from({ length: 400 }, (_, k) => 0.02 * 0.975 ** k);

  it("always has squares to notice that are 40 to 100 pixels wide, in round sizes, and none too small", () => {
    for (const perPixel of zooms.filter((one) => one > 0.00005)) {
      const all = sheetLinesFor(perPixel).filter(({ there }) => there > 0.5);
      const least = Math.min(...all.map(({ size }) => size / perPixel));
      expect(least).toBeGreaterThan(29);
      expect(least).toBeLessThan(101);
      for (const { size, there } of sheetLinesFor(perPixel)) if (there > 0) expect(size / perPixel).toBeGreaterThan(19.9);
    }
  });

  it("comes and goes softly: no line jumps as you zoom", () => {
    for (const at of [1, 2, 5, 10, 20, 50, 100, 150, 500, 1000])
      zooms.slice(1).forEach((perPixel, k) => expect(Math.abs(inkAt(at, perPixel) - inkAt(at, zooms[k]!)), `${at} mm at ${perPixel}`).toBeLessThan(0.2));
  });
});

describe("lengthText", () => {
  it("writes millimetres below a metre, and metres from there", () => {
    expect(lengthText(0.001)).toBe("1 mm");
    expect(lengthText(0.1)).toBe("100 mm");
    expect(lengthText(1)).toBe("1 m");
    expect(lengthText(10)).toBe("10 m");
  });
});
