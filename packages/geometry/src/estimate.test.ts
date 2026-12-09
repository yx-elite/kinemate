import { expect, test } from "vitest";
import { estimateStep } from "./estimate.ts";

const MB = 1_000_000;

// The big sample in docs/geometry.md: 546 MB of STEP text, read in 12.1 s, or its fast reopen copy
// opened in 6.5 s.
test("reading the fast reopen copy is almost done when it really ends, not halfway", () => {
  expect(estimateStep("read", 546 * MB, 6.5, { reopen: true })).toMatchObject({ progress: 0.95, secondsLeft: expect.closeTo(0, 0) });
  expect(estimateStep("read", 546 * MB, 12.1)).toMatchObject({ progress: 0.95, secondsLeft: expect.closeTo(0, 0) });
});
