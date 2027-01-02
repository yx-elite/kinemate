import { expect, it } from "vitest";
import { footOf, GIVES } from "./stage-rows";

const WORDS = { looks: 260, tools: 5 };
const ICONS = { looks: 105, tools: 5 };

it("keeps the bar in the middle, whatever stands beside it", () => {
  expect(footOf(1020, 0, WORDS)).toMatchObject({ lifted: false, stacked: false, fits: true });
  for (let free = 180; free < 1600; free += 20)
    for (const level of [0, 1, 2, 3, 4, 5]) {
      const { left, right } = footOf(free, level, level < GIVES.looks ? WORDS : ICONS);
      expect(left).toBe(right);
    }
});

it("lifts the cube over the bar when there is no room beside it, and then the tools", () => {
  expect(footOf(500, GIVES.extras, ICONS)).toMatchObject({ lifted: true, stacked: false, fits: true });
  expect(footOf(410, GIVES.extras, ICONS)).toMatchObject({ lifted: true, stacked: true, fits: true });
  // With no room for a line there is only the button and the seconds.
  expect(footOf(270, GIVES.dot, ICONS)).toMatchObject({ stacked: true, bar: 213 });
});

it("asks for more to give way before the cube is lifted", () => {
  expect(footOf(590, 0, WORDS).fits).toBe(false);
  expect(footOf(700, GIVES.extras, ICONS)).toMatchObject({ lifted: false, fits: true });
});

it("never makes the bar wider than its room", () => {
  for (let free = 180; free < 1600; free += 20)
    for (const level of [0, 1, 2, 3, 4, 5])
      for (const shape of [WORDS, ICONS, { looks: 0, tools: 3 }]) {
        const { left, right, bar, stacked } = footOf(free, level, shape);
        expect(bar + left + (stacked ? 0 : right)).toBeLessThanOrEqual(free);
      }
});
