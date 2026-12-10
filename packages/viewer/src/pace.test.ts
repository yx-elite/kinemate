import { describe, expect, it } from "vitest";
import { createPace, SLOW_BELOW, SLOW_REPORTS } from "./pace.ts";

const slow = SLOW_BELOW - 1;

/** A pace that has seen one slow report fewer than it takes. */
function almostSlow(pace = createPace()) {
  for (let report = 1; report < SLOW_REPORTS; report++) expect(pace.saw(slow)).toBe(false);
  return pace;
}

describe("createPace", () => {
  it("says the picture is slow only after enough slow reports in a row", () => {
    expect(almostSlow().saw(slow)).toBe(true);
  });

  it("starts again after one fast report, so a single hitch never counts", () => {
    const pace = almostSlow();
    expect(pace.saw(SLOW_BELOW)).toBe(false);
    expect(almostSlow(pace).saw(slow)).toBe(true);
  });

  it("keeps its count while the model stands still, and loses it when told to start again", () => {
    const pace = almostSlow();
    expect(pace.saw(null)).toBe(false);
    expect(pace.saw(slow)).toBe(true);
    almostSlow(pace).again();
    expect(pace.saw(slow)).toBe(false);
  });
});
