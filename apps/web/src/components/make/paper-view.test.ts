import { expect, it } from "vitest";
import { AT_HOME, between, isHome, kept, type PaperView, zoomed } from "./paper-view";

const at = ({ x, y, zoom }: PaperView, px: number, py: number) => [x + px * zoom, y + py * zoom];
const box = { left: 300, top: 70, width: 900, height: 700 };

it("keeps what is under the pointer there", () => {
  const before = { x: 40, y: -20, zoom: 1.5 };
  const [u, v] = [(500 - before.x) / before.zoom, (300 - before.y) / before.zoom];
  const after = zoomed(before, 1.3, 500, 300);
  expect(after.zoom).toBeCloseTo(1.95);
  expect(at(after, u, v)[0]).toBeCloseTo(500);
  expect(at(after, u, v)[1]).toBeCloseTo(300);
});

it("stays between its smallest and its biggest, and there too under the pointer", () => {
  const big = zoomed(AT_HOME, 1000, 500, 300);
  expect(big.zoom).toBe(12);
  expect(at(big, 500, 300)).toEqual([500, 300]);
  expect(zoomed(AT_HOME, 0.001, 0, 0).zoom).toBe(0.5);
});

it("never lets the drawing leave the free part of the stage", () => {
  for (const view of [{ x: 5000, y: 5000, zoom: 1 }, { x: -9000, y: -9000, zoom: 3 }, { x: 4000, y: -4000, zoom: 0.5 }]) {
    const now = kept(view, box);
    const [left, top] = at(now, box.left, box.top) as [number, number];
    const [right, bottom] = at(now, box.left + box.width, box.top + box.height) as [number, number];
    expect(left).toBeLessThanOrEqual(box.left + box.width - 79);
    expect(right).toBeGreaterThanOrEqual(box.left + 79);
    expect(top).toBeLessThanOrEqual(box.top + box.height - 79);
    expect(bottom).toBeGreaterThanOrEqual(box.top + 79);
  }
  // One that is well in sight stays where it is.
  expect(kept({ x: 30, y: 12, zoom: 1.2 }, box)).toEqual({ x: 30, y: 12, zoom: 1.2 });
});

it("goes home", () => {
  const far = { x: 100, y: 50, zoom: 4 };
  expect(between(far, AT_HOME, 0)).toEqual(far);
  expect(isHome(between(far, AT_HOME, 1))).toBe(true);
  expect(isHome(far)).toBe(false);
});
