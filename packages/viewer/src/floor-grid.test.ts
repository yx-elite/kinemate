import { describe, expect, it } from "vitest";
import { lengthText, squareSeen, squaresFor } from "./floor-grid.ts";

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

describe("lengthText", () => {
  it("writes millimetres below a metre, and metres from there", () => {
    expect(lengthText(0.001)).toBe("1 mm");
    expect(lengthText(0.1)).toBe("100 mm");
    expect(lengthText(1)).toBe("1 m");
    expect(lengthText(10)).toBe("10 m");
  });
});
