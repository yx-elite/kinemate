import { expect, test } from "vitest";
import { timeLeft } from "./time-left";

test("the time left is rounded, so its words don't jump", () => {
  expect([2, 12, 59, 61, 180].map(timeLeft)).toEqual(["almost done", "about 20 s left", "about 60 s left", "about 1 min left", "about 3 min left"]);
});
