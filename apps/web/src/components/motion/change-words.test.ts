import type { MotionStep } from "@kinemate/schema";
import { describe, expect, it } from "vitest";
import { changeLines } from "./change-words";

const motion = {
  belts: [],
  groups: [{ id: "stop1", name: "Stopper", kind: "slide" as const, parts: ["/m/rod"], axis: [0, 0, 1] as [number, number, number], travel: 25, why: "x", sure: "high" as const }],
  steps: [] as MotionStep[],
};
const step: MotionStep = { id: "s1", do: "move", group: "stop1", to: 25, start: { first: true }, time: 0.6, by: "kinora", profile: "air" };

describe("changeLines", () => {
  it("says what changed on each step, from before to after", () => {
    const lines = changeLines(motion as never, [
      { id: "s1", before: step, after: { ...step, time: 0.4 } },
      { id: "s2", before: null, after: { ...step, id: "s2", to: 0, start: { after: "s1" }, time: 0.3 } },
      { id: "s3", before: { ...step, id: "s3" }, after: null },
      { id: "s1", before: step, after: { ...step, to: 20, profile: "smooth", seeThrough: { parts: ["/m/guard"], why: "It hides the rod.", accepted: false } } },
    ]);
    expect(lines).toEqual([
      "Stopper: time 0.6 → 0.4 s",
      "Stopper: new step, Stopper to 0 mm, 0.3 s, after Stopper",
      "Stopper: step removed (Stopper to 25 mm)",
      "Stopper: to 25 → 20 mm, air → smooth profile, 1 part see-through while it plays",
    ]);
  });
});
