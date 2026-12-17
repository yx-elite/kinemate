import { type DrawnBox, mergeProposal, type ShotCamera, timing, TOUR_FADE, TOUR_GLIDE, type TourShot } from "@kinemate/schema";
import { type CameraPose, dollyPose, shotPose } from "@kinemate/viewer";
import { describe, expect, it } from "vitest";
import { cameraFrame, followOf, momentOf, passOf, type ShotFrame, shotViews } from "./tour-path";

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

describe("the way into a shot", () => {
  const into = (transition: TourShot["transition"]) => passOf([shots[0]!, { ...shots[1]!, transition }], 0, cycle, hold, 0);

  it("cuts to the next shot at once, with no glide", () => {
    const pass = into("cut");
    const lift = pass.times.shots[2]!;
    expect(lift.arrive).toBe(lift.start);
    expect(at(pass, lift.start - 0.01).shot).toBe(0);
    expect(at(pass, lift.start)).toMatchObject({ shot: 1, pose: shotPose(bases[1]!, "push", 0, sky), dark: 0 });
  });

  it("fades to dark on the shot before, jumps while dark, and comes back on the next shot with its words", () => {
    const pass = into("fade");
    const lift = pass.times.shots[2]!;
    expect(lift.arrive - lift.start).toBe(TOUR_FADE);
    const quarter = at(pass, lift.start + TOUR_FADE / 4);
    expect(quarter).toMatchObject({ shot: 0, pose: shotPose(bases[0]!, "orbit", 1, sky), through: 1 });
    expect(quarter.dark).toBeCloseTo(0.5);
    expect(at(pass, lift.start + TOUR_FADE / 2).dark).toBeCloseTo(1);
    const later = at(pass, lift.start + (3 * TOUR_FADE) / 4);
    expect(later).toMatchObject({ shot: 1, pose: shotPose(bases[1]!, "push", 0, sky) });
    expect(later.dark).toBeCloseTo(0.5);
    expect(at(pass, lift.arrive).dark).toBe(0);
  });

  it("still fades with less motion, as a fade does not move the camera", () => {
    expect(at(into("fade"), into("fade").times.shots[2]!.start + TOUR_FADE / 2, true).dark).toBeCloseTo(1);
  });
});

describe("where a shot looks from", () => {
  it("gives the views as it arrives, halfway and at its end, each with the cycle's time, to find what is in the way", () => {
    const pass = passOf(shots, 0, cycle, hold, 0);
    const lift = pass.times.shots[2]!;
    const views = shotViews(pass, 1, frames, cycle, false);
    expect(views).toHaveLength(3);
    expect(views[0]).toEqual({ pose: shotPose(bases[1]!, "push", 0, sky), at: at(pass, lift.arrive).playhead });
    expect(views[2]!.pose.position[0]).toBeCloseTo(shotPose(bases[1]!, "push", 1, sky).position[0]!, 2);
    expect(shotViews(pass, 5, frames, cycle, false)).toEqual([]);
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

describe("what a camera follows", () => {
  // An arm 1 m long turns a quarter round the z axis at its foot in its 1 s step; its gripper is at its far end.
  const arm = mergeProposal(null, "p001", {
    belts: [],
    groups: [{ id: "arm", name: "Arm", parts: ["/m/arm"], evidence: "a hinge", sure: "high", kind: "turn", axis: [0, 0, 1], origin: [0, 0, 0], travel: 90, modelledAt: 0 }],
    stations: [],
    cycle: [{ id: "swing", do: "move", group: "arm", to: 90, start: { first: true }, time: 1, why: "swings" }],
  });
  const boxes = new Map<string, DrawnBox>([["arm", [[0, -10, 0], [1000, 10, 20]]]]);
  const close = (point: readonly number[] | null, to: readonly number[]) => to.forEach((at, axis) => expect(point?.[axis]).toBeCloseTo(at));

  it("follows a group by the middle of its box", () => {
    close(followOf(arm, boxes)("arm", 1), [0, 0.5, 0.01]);
  });

  it("follows a part inside a group from where the 3D view finds it, round with its group", () => {
    // The view finds the gripper with the arm turned all the way: it is drawn at the arm's far end.
    const follow = followOf(arm, boxes, () => ({ middle: [0, 1, 0.01], seconds: 1 }));
    close(follow("/m/arm/gripper", 0), [1, 0, 0.01]);
    close(follow("/m/arm/gripper", 1), [0, 1, 0.01]);
  });

  it("follows the group's middle while none of the part shows, and nothing for a part no group moves", () => {
    const follow = followOf(arm, boxes, () => null);
    close(follow("/m/arm/gripper", 1), [0, 0.5, 0.01]);
    expect(follow("/m/frame", 1)).toBeNull();
  });

  it("keeps following the group's middle once it stood in, so the camera never jumps when the part shows again", () => {
    let shows = false;
    const follow = followOf(arm, boxes, () => (shows ? { middle: [0, 1, 0.01], seconds: 1 } : null));
    const before = follow("/m/arm/gripper", 1);
    shows = true;
    expect(follow("/m/arm/gripper", 1)).toEqual(before);
  });
});
