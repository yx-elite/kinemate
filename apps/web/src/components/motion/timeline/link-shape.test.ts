import { describe, expect, it } from "vitest";
import { linkShape } from "./link-shape";

/** Where a path ends: its last level run. */
const endOf = (d: string) => Number(/H(-?[\d.]+)$/.exec(d)![1]);
const bars = { a0: 100, a1: 180, ya: 11.5, yb: 59.5, half: 9, together: false };

describe("linkShape", () => {
  it("leaves the first bar's end, and comes down close to a step that waits a while", () => {
    const link = linkShape({ ...bars, b0: 300 });
    expect(link).toMatchObject({ x: 180, y: 11.5, waits: true });
    expect(link.d.startsWith("M180 11.5H")).toBe(true);
    expect(endOf(link.d)).toBe(296.5);
  });

  it("drops from the first bar's own edge when the next step starts at once", () => {
    const link = linkShape({ ...bars, b0: 181 });
    expect(link).toMatchObject({ y: 20.5, waits: false });
    expect(link.x).toBeGreaterThan(100);
    expect(link.x).toBeLessThan(181);
    // To a row above, it leaves the bar's top edge.
    expect(linkShape({ ...bars, ya: 59.5, yb: 11.5, b0: 181 }).y).toBe(50.5);
  });

  it("joins two steps that start together on their left", () => {
    const link = linkShape({ ...bars, b0: 100, together: true });
    expect(link).toMatchObject({ x: 100, y: 11.5, waits: false });
    const left = Number(/^M100 11.5H([\d.]+)q-/.exec(link.d)![1]);
    expect(left).toBeLessThan(100);
  });

  it("keeps an upright line on the middle of a pixel, and turns no rounder than there is room for", () => {
    const near = linkShape({ ...bars, yb: 19.5, b0: 300 });
    expect(near.d).toContain("q4 0 4 4");
    const upright = Number(/H([\d.]+)q/.exec(near.d)![1]) + 4;
    expect(upright % 1).toBe(0.5);
  });
});
