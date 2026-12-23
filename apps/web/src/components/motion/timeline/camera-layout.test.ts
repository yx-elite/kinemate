import { onLine, type TourShot } from "@kinemate/schema";
import { describe, expect, it } from "vitest";
import { cyclesOf, laneOf, roomFor } from "./camera-layout";

const timing = { cycle: 20, times: new Map([["up", { start: 8, end: 9 }]]) };
const shot = (id: string, at: number, seconds: number, more: Partial<TourShot> = {}): TourShot => ({ id, title: id, from: [0, -1, 1], move: "push", seconds, at, ...more });
const lane = (shots: readonly TourShot[], cycle = 1) => laneOf(onLine(shots, timing), timing, cycle);
const bars = (shots: readonly TourShot[], cycle = 1) => lane(shots, cycle).bars.map(({ shot: { id }, n, from, to }) => [id, n, from, to]);

describe("the camera's row", () => {
  it("shows each shot from when the camera is there until it sets off, and how it goes to the next", () => {
    const shots = [shot("a", 0, 6), shot("b", 7.5, 4), shot("c", 11.5, 2, { transition: "cut" }), shot("d", 14.5, 5.5, { transition: "fade" })];
    expect(bars(shots)).toEqual([["a", 1, 0, 6], ["b", 2, 7.5, 11.5], ["c", 3, 11.5, 13.5], ["d", 4, 14.5, 20]]);
    expect(lane(shots).ways).toEqual([
      { id: "b", way: "glide", from: 6, to: 7.5, skips: false },
      { id: "c", way: "cut", from: 11.5, to: 11.5, skips: false },
      { id: "d", way: "fade", from: 13.5, to: 14.5, skips: false },
    ]);
    expect(lane(shots).gaps).toEqual([]);
  });

  it("marks what the film skips: before the first shot, between two far apart, and after the last", () => {
    const { ways, gaps } = lane([shot("a", 2, 3), shot("b", 10, 3), shot("c", 17, 2, { transition: "fade" })]);
    expect(gaps).toEqual([{ from: 0, to: 2 }, { from: 5, to: 10 }, { from: 13, to: 16 }, { from: 19, to: 20 }]);
    expect(ways).toEqual([{ id: "b", way: "cut", from: 10, to: 10, skips: true }, { id: "c", way: "fade", from: 16, to: 17, skips: true }]);
  });

  it("cuts a shot that runs on into the next cycle in two, and shows each cycle's own", () => {
    const shots = [shot("a", 0, 10), shot("b", 15, 10), shot("c", 8, 4, { cycle: 2 })];
    expect(cyclesOf(shots, timing)).toBe(2);
    expect(bars(shots)).toEqual([["a", 1, 0, 10], ["b", 2, 15, 20]]);
    expect(bars(shots, 2)).toEqual([["b", 2, 0, 5], ["c", 3, 8, 12]]);
    expect(lane(shots, 2).bars.map(({ starts, ends }) => [starts, ends])).toEqual([[false, true], [true, true]]);
    expect(lane(shots, 3)).toEqual({ bars: [], ways: [], gaps: [{ from: 0, to: 20 }] });
  });

  it("keeps a covered shot, last, and has one cycle with no shots", () => {
    expect(lane([shot("a", 0, 6), shot("b", 5, 2, { transition: "cut" }), shot("c", 5, 5, { transition: "cut" })]).bars.map((bar) => [bar.shot.id, bar.covered])).toEqual([["a", false], ["c", false], ["b", true]]);
    expect(cyclesOf([], timing)).toBe(1);
    expect(laneOf([shot("a", 0, 5)], { cycle: 0, times: new Map() }, 1)).toEqual({ bars: [], ways: [], gaps: [] });
  });
});

describe("a shot's bar", () => {
  it("shows as much as fits", () => {
    expect([300, 200, 80, 30, 10].map((width) => roomFor(width, "Layer 2"))).toEqual(["both", "words", "title", "icon", "picture"]);
  });
});
