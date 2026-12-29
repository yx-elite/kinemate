import { type Guide, GUIDE_LESSONS, GUIDE_STEPS } from "@kinemate/schema";
import { describe, expect, it } from "vitest";
import { goesOn, isReady, lessonNow, onGuidePage, stepNow, stepsOf, STOPS, withDone } from "./guide-steps";

const guide = (change: Partial<Guide> = {}): Guide => ({ workspaceId: "w", moduleId: "cell", sample: "cell", done: [], hidden: false, ...change });

describe("the guide's steps", () => {
  it("compare two files only on the sample, which has a second one", () => {
    expect(stepsOf(guide())).toContain("update");
    expect(stepsOf(guide({ sample: undefined }))).not.toContain("update");
  });

  it("go on with the first one not done, also when a later one is", () => {
    expect(stepNow(guide({ done: ["look", "share"] }))).toBe("motion");
    expect(stepNow(guide({ sample: undefined, done: ["look", "motion", "play", "time", "share"] }))).toBeUndefined();
  });

  it("skip what needs a motion along with the motion", () => {
    expect(stepNow(withDone(guide({ done: ["look"] }), "motion", true))).toBe("update");
    expect(stepNow(withDone(guide({ done: ["look"] }), "motion"))).toBe("play");
  });
});

describe("the guide's lessons", () => {
  it("come when you pick one, and then the guide goes on where it was", () => {
    const picked = guide({ done: ["look"], now: "video" });
    expect([stepNow(picked), lessonNow(picked)]).toEqual(["video", "video"]);
    const after = withDone(picked, "video");
    expect([stepNow(after), lessonNow(after)]).toEqual(["motion", undefined]);
  });

  it("don't count for being ready", () => {
    expect(isReady(guide({ done: [...GUIDE_STEPS] }))).toBe(true);
    expect(isReady(guide({ done: [...GUIDE_LESSONS] }))).toBe(false);
  });

  it("can all be finished, and each place that waits for another can be reached", () => {
    for (const lesson of GUIDE_LESSONS) {
      const stops = STOPS[lesson];
      expect(stops.some(({ ends, last }) => ends || last), lesson).toBe(true);
      for (const { after } of stops) if (after) expect(stops.some((stop) => stop.at === after && goesOn(lesson, stop)), `${lesson}: ${after}`).toBe(true);
    }
  });
});

it("knows the pages of its own module, and not those of one whose name starts the same", () => {
  const page = (moduleId: string) => `/workspaces/w/modules/${moduleId}/motion`;
  expect([onGuidePage(guide(), page("cell")), onGuidePage(guide(), page("cell-2"))]).toEqual([true, false]);
});
