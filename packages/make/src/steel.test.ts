import { describe, expect, it } from "vitest";
import { gradeOf, nearTubes, sectionOf, throatFor, tubeOf, tubesFor } from "./steel.ts";

describe("steel tubes", () => {
  it("has the section that the printed tables give", () => {
    // 100x100x5: 18.4 cm², 271 cm⁴, 54.2 cm³, read in two published tables.
    const { area, ih, wh } = sectionOf(tubeOf(100, 100, 5));
    expect([area / 100, ih / 1e4, wh / 1e3].map((x) => Number(x.toPrecision(3)))).toEqual([18.4, 271, 54.2]);
  });
  it("knows both ways of a rectangular one", () => {
    const [flat, upright] = [sectionOf(tubeOf(100, 50, 4)), sectionOf(tubeOf(50, 100, 4))];
    expect(flat.ih).toBeCloseTo(upright.ib, 6);
    expect(upright.ih).toBeGreaterThan(2 * flat.ih);
  });
  it("says which is on the list, and what is near to one that isn't", () => {
    expect(tubeOf(50, 100, 4)).toMatchObject({ standard: "EN 10219-2", code: "100 x 50 x 4", r: 8, ri: 4 });
    expect(tubeOf(97, 97, 5).standard).toBeNull();
    expect(nearTubes(97, 97, 5)[0]).toBe("100 x 100 x 5");
  });
  it("finds the lightest that holds", () => {
    const [first] = tubesFor({ load: 500, span: 800 });
    expect(first).toMatch(/^\d+ x \d+ x [\d.]+, [\d.]+ kg\/m, corners r [\d.]+: bends/);
  });
  it("sizes a weld by the thinner piece", () => {
    expect([throatFor(5, 15), throatFor(3, 10), throatFor(2, 8), throatFor(15, 20)]).toEqual([3.5, 3, 2, 6]);
    expect(gradeOf("S235JR")?.tube).toBe("S235JRH");
    expect(gradeOf("EN AW-6082 T6")).toBeNull();
  });
});
