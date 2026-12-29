import type { MotionStep, StepTime } from "@kinemate/schema";
import { describe, expect, it } from "vitest";
import { SIZES } from "./lane";
import { type LinkMap, linkTo } from "./links";

const step = (id: string, start: MotionStep["start"]): MotionStep => ({ id, do: "run", belt: "b", start, time: 1, by: "you" });

describe("linkTo vertical culling", () => {
  const s1 = step("s1", { first: true });
  const s2 = step("s2", { after: "s1" });
  const s3 = step("s3", { after: "s2" });
  const s4 = step("s4", { after: "s3" });
  const map: LinkMap = {
    steps: new Map([
      ["s1", s1],
      ["s2", s2],
      ["s3", s3],
      ["s4", s4],
    ]),
    times: new Map<string, StepTime>([
      ["s1", { start: 0, end: 1 }],
      ["s2", { start: 1, end: 2 }],
      ["s3", { start: 2, end: 3 }],
      ["s4", { start: 3, end: 4 }],
    ]),
    places: new Map([
      ["s1", { y: 10, hue: "teal", folded: false }],
      ["s2", { y: 40, hue: "teal", folded: false }],
      ["s3", { y: 500, hue: "coral", folded: false }],
      ["s4", { y: 550, hue: "coral", folded: false }],
    ]),
    after: new Map([
      ["s1", ["s2"]],
      ["s2", ["s3"]],
      ["s3", ["s4"]],
    ]),
    scale: { perSecond: 100, from: 0, to: 1000, wide: 1000 },
    sizes: SIZES.larger,
  };

  it("culls links entirely above or below viewY while keeping links that span across the viewport", () => {
    const viewY = { top: 100, bottom: 300 };
    // s1 (y=10) -> s2 (y=40): completely above viewport -> culled.
    expect(linkTo(map, "s2", viewY)).toBeNull();
    // s3 (y=500) -> s4 (y=550): completely below viewport -> culled.
    expect(linkTo(map, "s4", viewY)).toBeNull();
    // s2 (y=40) -> s3 (y=500): both endpoints outside [100, 300], but line spans across it -> kept!
    expect(linkTo(map, "s3", viewY)).not.toBeNull();
    // Without viewY, all three draw.
    expect(linkTo(map, "s2")).not.toBeNull();
    expect(linkTo(map, "s4")).not.toBeNull();
  });
});
