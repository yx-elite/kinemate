import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { directionOf, easeInOut, turnToward, type ViewSide, VIEWS } from "./views.ts";

describe("directionOf", () => {
  it("looks at the front from -Y, as the camera starts", () => {
    expect(directionOf(VIEWS.front).toArray()).toEqual([0, -1, 0]);
  });

  it("leans a view from above toward the front, so the front shows at the bottom of the picture", () => {
    const top = directionOf(VIEWS.top);
    expect(top.z).toBeCloseTo(1, 5);
    expect(top.y).toBeLessThan(0);
    expect(directionOf(VIEWS.bottom).y).toBeLessThan(0);
  });

  it("points a cube corner evenly between its three sides", () => {
    const corner = directionOf([1, -1, 1]);
    expect(corner.length()).toBeCloseTo(1);
    expect(corner.x).toBeCloseTo(corner.z);
  });
});

describe("turnToward", () => {
  it("starts at one side, ends at the other, and stays one long in between", () => {
    const [front, top] = [directionOf(VIEWS.front), directionOf(VIEWS.top)];
    expect(turnToward(front, top, 0).distanceTo(front)).toBeLessThan(1e-9);
    expect(turnToward(front, top, 1).distanceTo(top)).toBeLessThan(1e-9);
    expect(turnToward(front, top, 0.5).length()).toBeCloseTo(1);
  });

  it("turns from front to back around the side, never through the model", () => {
    const half = turnToward(directionOf(VIEWS.front), directionOf(VIEWS.back), 0.5);
    expect(half.length()).toBeCloseTo(1);
    expect(half.distanceTo(new Vector3())).toBeGreaterThan(0.99);
  });

  it("turns between any two views above the floor round the machine, as from left to right, never under the floor", () => {
    const steps = [-1, 0, 1] as const;
    const above = steps.flatMap((x) => steps.flatMap((y) => ([0, 1] as const).map((z): ViewSide => [x, y, z]))).filter((side) => side.some(Boolean));
    for (const from of above) {
      for (const to of above) {
        for (let step = 0; step <= 20; step++) expect(turnToward(directionOf(from), directionOf(to), step / 20).z, `${from} to ${to}`).toBeGreaterThanOrEqual(-1e-9);
        expect(turnToward(directionOf(from), directionOf(to), 1).distanceTo(directionOf(to)), `${from} to ${to}`).toBeLessThan(1e-9);
      }
    }
  });
});

describe("easeInOut", () => {
  it("runs from 0 to 1, halfway at the middle", () => {
    expect([easeInOut(0), easeInOut(0.5), easeInOut(1)]).toEqual([0, 0.5, 1]);
  });
});
