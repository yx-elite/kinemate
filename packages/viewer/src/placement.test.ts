import { describe, expect, it } from "vitest";
import { pickedBy, sideToward, turnOf } from "./placement.ts";

/** The workspace's own sides, as directions in the scene. */
const FRONT = [0, -1, 0] as const;
const RIGHT = [1, 0, 0] as const;
const BACK = [0, 1, 0] as const;
const LEFT = [-1, 0, 0] as const;

describe("turnOf", () => {
  it("leaves the front a module has when nobody chose one, for both up axes", () => {
    expect(turnOf({ up: "z", front: "-y" })).toBeCloseTo(0);
    expect(turnOf({ up: "y", front: "+z" })).toBeCloseTo(0);
  });

  it("turns the chosen front a quarter turn at a time, clockwise seen from above", () => {
    expect(turnOf({ up: "z", front: "+x" })).toBeCloseTo(-Math.PI / 2);
    expect(turnOf({ up: "z", front: "+y" })).toBeCloseTo(-Math.PI);
    expect(turnOf({ up: "y", front: "-x" })).toBeCloseTo((-3 * Math.PI) / 2);
  });
});

describe("sideToward", () => {
  it("names the side of a Z-up drawing that faces each side of the workspace, as it stands now", () => {
    const placed = { up: "z", front: "-y" } as const;
    expect([FRONT, RIGHT, BACK, LEFT].map((side) => sideToward(side, placed))).toEqual(["-y", "+x", "+y", "-x"]);
  });

  it("names the side of a Y-up drawing, whose +Z faces the front once it stands upright", () => {
    const placed = { up: "y", front: "+z" } as const;
    expect([FRONT, RIGHT, BACK, LEFT].map((side) => sideToward(side, placed))).toEqual(["+z", "+x", "-z", "-x"]);
  });

  it("counts the turn of a machine whose front was chosen", () => {
    // +X stands at the front now, so the drawing's -Y is on the workspace's left, and its +Y on the right.
    const placed = { up: "z", front: "+x" } as const;
    expect([FRONT, RIGHT, BACK, LEFT].map((side) => sideToward(side, placed))).toEqual(["+x", "+y", "-x", "-y"]);
    expect(sideToward(RIGHT, { up: "y", front: "-x" })).toBe("+z");
  });

  it("snaps a camera that looks down at an angle to the nearest side along the floor", () => {
    // The camera's starting place: front right, a little above.
    expect(sideToward([2250, -3100, 1580], { up: "z", front: "-y" })).toBe("-y");
    expect(sideToward([3100, -2250, 1580], { up: "z", front: "-y" })).toBe("+x");
  });

  it("finds no side for a direction more up or down than sideways, such as a view from the top", () => {
    expect(sideToward([0, -1e-3, 1], { up: "z", front: "-y" })).toBeNull();
    expect(sideToward([0.5, 0, -0.9], { up: "y", front: "+z" })).toBeNull();
  });
});

describe("pickedBy", () => {
  const placed = { up: "z", front: "-y" } as const;

  it("picks the front by the side an upright face faces, and refuses a level one", () => {
    expect(pickedBy("front", { height: 0.2, normal: RIGHT }, placed)).toEqual({ front: "+x" });
    expect(pickedBy("front", { height: 0.2, normal: [0, 0, 1] }, placed)).toBeNull();
  });

  it("picks the floor on a level face, in mm, and refuses an upright one", () => {
    expect(pickedBy("floor", { height: -0.012_345_6, normal: [0, 0, -1] }, placed)).toEqual({ floor: -12.35 });
    expect(pickedBy("floor", { height: 0.2, normal: RIGHT }, placed)).toBeNull();
  });
});
