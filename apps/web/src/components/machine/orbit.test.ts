import { describe, expect, it } from "vitest";
import { around } from "./orbit";

const near = (point: number[]) => point.map((value) => Math.round(value * 1000) / 1000);

describe("around", () => {
  it("walks round the upright axis, at the same height and distance from what it looks at", () => {
    const pose = { position: [3, 1, 6], target: [1, 1, 5] } as const;
    expect(near(around({ position: [...pose.position], target: [...pose.target] }, "z", 90).position)).toEqual([1, 3, 6]);
    expect(near(around({ position: [...pose.position], target: [...pose.target] }, "z", -90).position)).toEqual([1, -1, 6]);
  });
  it("keeps to the axis of a drawing with Y up", () => {
    expect(near(around({ position: [2, 4, 0], target: [0, 0, 0] }, "y", 90).position)).toEqual([0, 4, -2]);
  });
  it("stays where it is for no turn", () => {
    expect(around({ position: [2, 4, 1], target: [0, 1, 0] }, "z", 0)).toEqual({ position: [2, 4, 1], target: [0, 1, 0] });
  });
});
