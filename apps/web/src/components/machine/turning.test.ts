import { describe, expect, it } from "vitest";
import { turning } from "./turning";

const run = (turn: ReturnType<typeof turning>, seconds: number) => {
  let now = turn.step(0);
  for (let at = 0; at < seconds; at += 1 / 60) now = turn.step(1 / 60);
  return now;
};

describe("turning", () => {
  it("starts from the front and goes round slowly, once in about 45 seconds", () => {
    const turn = turning();
    expect(turn.step(0)).toEqual({ yaw: 0, back: 0 });
    const before = run(turn, 5).yaw;
    expect(run(turn, 45).yaw - before).toBeCloseTo(360, -1);
  });
  it("goes home the short way", () => {
    const turn = turning();
    expect(run(turn, 30).yaw).toBeGreaterThan(200);
    turn.goHome(true);
    expect(run(turn, 2).yaw).toBeCloseTo(360, 0);
    expect(turn.isHome()).toBe(true);
  });
});
