import { type ShotCamera, timing, TOUR_GLIDE, type TourShot } from "@kinemate/schema";
import { type CameraPose, dollyPose, shotPose } from "@kinemate/viewer";
import { describe, expect, it } from "vitest";
import { cameraFrame, type ShotFrame, momentOf, passOf } from "./tour-path";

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
const frames: ShotFrame[] = shots.map((shot, n) => (u) => shotPose(bases[n]!, shot.move, u, sky));
const at = (pass: ReturnType<typeof passOf>, t: number, still = false) => momentOf(pass, t, frames, cycle, still);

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

describe("a shot that sets its own camera", () => {
  const still: ShotCamera["start"] = { position: [1000, -2000, 500], target: [0, 0, 0] };

  it("dollies from its start to its end, given in mm", () => {
    const frame = cameraFrame({ start: still, end: { position: [3000, -2000, 500], target: [1000, 0, 0] } }, 0);
    const start: CameraPose = { position: [1, -2, 0.5], target: [0, 0, 0] };
    const end: CameraPose = { position: [3, -2, 0.5], target: [1, 0, 0] };
    expect(frame(0, 0)).toEqual(start);
    expect(frame(1, 0)).toEqual(end);
    expect(frame(0.5, 0)).toEqual(dollyPose(start, end, 0.5));
  });

  it("moves with the thing it follows, from where the thing stood as its step started", () => {
    // The pallet rides 100 mm along x for each second of the cycle.
    const follow = (id: string, seconds: number) => (id === "pallet" ? [seconds / 10, 0, 0] : null);
    const frame = cameraFrame({ start: still, end: still, follow: "pallet" }, 2, follow);
    expect(frame(0, 2).position).toEqual([1, -2, 0.5]);
    const later = frame(0.5, 5);
    expect(later.position[0]).toBeCloseTo(1.3);
    expect(later.target[0]).toBeCloseTo(0.3);
  });

  it("stays where its poses say when the thing's place is not known", () => {
    const frame = cameraFrame({ start: still, end: still, follow: "lost" }, 0, () => null);
    expect(frame(1, 3).position).toEqual([1, -2, 0.5]);
  });
});
