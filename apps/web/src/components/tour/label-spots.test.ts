import { describe, expect, it } from "vitest";
import { labelSpots } from "./label-spots";

describe("labelSpots", () => {
  it("stands a label behind its camera", () => {
    expect(labelSpots([{ at: { x: 100, y: 50 }, looks: "left", width: 40 }])).toEqual([{ side: "right", left: 118, top: 39 }]);
    expect(labelSpots([{ at: { x: 100, y: 50 }, looks: "right", width: 40 }])).toEqual([{ side: "left", left: 42, top: 39 }]);
  });

  it("goes to another side when a badge stands there, the camera before it keeping its place", () => {
    const [first, second] = labelSpots([
      { at: { x: 150, y: 50 }, looks: "left", width: 80 },
      { at: { x: 100, y: 50 }, looks: "left", width: 40 },
    ]);
    expect(first!.side).toBe("right");
    expect(second!.side).toBe("under");
  });

  it("goes past a label that is there already", () => {
    // The first one's label stands right over the second badge, and over the place on its right.
    const spots = labelSpots([
      { at: { x: 100, y: 50 }, looks: "left", width: 80 },
      { at: { x: 104, y: 76 }, looks: "left", width: 20 },
      { at: { x: 104, y: 80 }, looks: "left", width: 20 },
    ]);
    expect(new Set(spots.map(({ side }) => side)).size).toBeGreaterThan(1);
  });

  it("goes back behind its camera only once there is room to spare", () => {
    const beside = (x: number) =>
      labelSpots([
        { at: { x, y: 50 }, looks: "left", width: 80 },
        { at: { x: 100, y: 50 }, looks: "left", width: 40, was: "under" },
      ])[1]!.side;
    // Its place on the right ends at 158, and the other badge starts 12 before its middle.
    expect(beside(150)).toBe("under");
    expect(beside(174)).toBe("under");
    expect(beside(190)).toBe("right");
  });
});
