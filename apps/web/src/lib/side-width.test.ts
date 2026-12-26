import { expect, test } from "vitest";
import { keptSideWidth, SIDE_WIDTH, sideWidthOf } from "./side-width";

test("the sidebar comes back as wide as you left it", () => {
  expect(sideWidthOf(keptSideWidth(333))).toBe(333);
  expect(sideWidthOf(keptSideWidth(SIDE_WIDTH.start))).toBe(SIDE_WIDTH.start);
});

test("a width that makes no sense never gets through", () => {
  for (const kept of [undefined, "", "wide", "NaN", "Infinity"]) expect(sideWidthOf(kept)).toBe(SIDE_WIDTH.start);
  expect(sideWidthOf("5")).toBe(SIDE_WIDTH.least);
  expect(sideWidthOf("9000")).toBe(SIDE_WIDTH.most);
});
