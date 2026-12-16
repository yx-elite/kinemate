import { timing, TOUR_GLIDE, type TourShot } from "@kinemate/schema";
import { type CameraPose, shotPose } from "@kinemate/viewer";
import { describe, expect, it } from "vitest";
import { momentOf, passOf } from "./tour-path";

const steps = [
  { id: "up", start: { first: true as const }, time: 2 },
  { id: "down", start: { after: "up" }, time: 2 },
];
const cycle = timing(steps);
const shots: TourShot[] = [
  { id: "a", title: "Whole", from: [1, -1, 1], move: "orbit", seconds: 4 },
  { id: "b", title: "Lift", from: [-1, -1, 1], move: "push", step: "down", seconds: 3 },
];
const bases: CameraPose[] = [
  { position: [4, -4, 4], target: [0, 0, 0] },
  { position: [-2, -2, 2], target: [0, 0, 1] },
];
const hold: CameraPose = { position: [10, 0, 0], target: [0, 0, 0] };
const sky = [0, 0, 1];
const at = (pass: ReturnType<typeof passOf>, t: number, still = false) => momentOf(pass, t, shots, bases, cycle, sky, still);

describe("a pass of the tour", () => {
  it("plays the shots from the one it starts at, after a still one that holds the camera where it stood", () => {
    const pass = passOf(shots, 1, cycle, hold);
    expect(pass.order).toEqual([1]);
    expect(pass.times.shots[0]).toEqual({ start: 0, arrive: 0, end: 0 });
    expect(at(pass, 0)).toMatchObject({ pose: hold, shot: 1, through: 0 });
  });

  it("sets the cycle where the first shot of a step gets there half a second before its step starts", () => {
    const pass = passOf(shots, 1, cycle, hold);
    const lift = pass.times.shots[1]!;
    expect(lift.arrive).toBeCloseTo(TOUR_GLIDE);
    // The step "down" starts at 2 s; the camera gets there 0.5 s before.
    expect(at(pass, lift.arrive).playhead).toBeCloseTo(1.5);
  });

  it("glides from the shot before to the next, then moves as the shot says, and the cycle loops on", () => {
    const pass = passOf(shots, 0, cycle, hold, 0);
    const [, whole, lift] = pass.times.shots;
    expect(at(pass, whole!.arrive).pose).toEqual(shotPose(bases[0]!, "orbit", 0, sky));
    const middle = at(pass, (lift!.start + lift!.arrive) / 2);
    expect(middle.shot).toBe(1);
    expect(middle.pose).not.toEqual(shotPose(bases[1]!, "push", 0, sky));
    expect(at(pass, lift!.end).pose).toEqual(shotPose(bases[1]!, "push", 1, sky));
    expect(at(pass, lift!.end).through).toBe(1);
    expect(at(pass, 9).playhead).toBeCloseTo(9 % 4);
  });

  it("cuts from shot to shot and holds still in each with less motion", () => {
    const pass = passOf(shots, 0, cycle, hold, 0);
    const lift = pass.times.shots[2]!;
    expect(at(pass, lift.start + 0.1, true).pose).toEqual(shotPose(bases[1]!, "push", 0.5, sky));
    expect(at(pass, lift.end, true).pose).toEqual(shotPose(bases[1]!, "push", 0.5, sky));
  });
});
