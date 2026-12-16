import { EMPTY_MOTION, type MotionFile, timing, TourShot } from "@kinemate/schema";
import { describe, expect, it } from "vitest";
import { autoTour, compass } from "./auto-tour";

const finding = { evidence: "Seen", sure: "high" as const };
const motion: MotionFile = {
  ...EMPTY_MOTION,
  belts: [{ id: "infeed", name: "Infeed belt", parts: ["Line/Infeed"], ...finding, direction: [1, 0, 0], surface: 700 }],
  groups: [
    { id: "lift", name: "Lift", parts: ["Line/Lift"], ...finding, kind: "slide", axis: [0, 0, 1], travel: 40, modelledAt: 0 },
    { id: "pusher", name: "Pusher", parts: ["Line/Pusher"], ...finding, kind: "slide", axis: [0, 1, 0], travel: 80, modelledAt: 0 },
    { id: "arm", name: "Arm", parts: ["Line/Arm"], ...finding, kind: "turn", axis: [0, 0, 1], origin: [0, 0, 0], travel: 90, modelledAt: 0 },
  ],
  steps: [
    { id: "run", do: "run", belt: "infeed", start: { first: true }, time: 2, by: "you" },
    { id: "up", do: "move", group: "lift", to: 40, profile: "smooth", start: { after: "run" }, time: 1, by: "you" },
    { id: "push", do: "move", group: "pusher", to: 80, profile: "smooth", start: { after: "up" }, time: 1.5, by: "you" },
    { id: "down", do: "move", group: "lift", to: 0, profile: "smooth", start: { with: "push" }, time: 1, by: "you" },
    { id: "swing", do: "move", group: "arm", to: 90, profile: "smooth", start: { after: "push" }, time: 2, by: "you" },
  ],
};

describe("the tour made from the motion", () => {
  const made = autoTour(motion, { up: "z", front: "-y" }, timing(motion.steps), "Infeed");

  it("shows the whole machine, then each mover once in the order the cycle first moves it, then the whole cycle", () => {
    expect(made.map((shot) => shot.title)).toEqual(["Infeed", "Infeed belt", "Lift", "Pusher", "Arm", "One full cycle"]);
    expect(made.map((shot) => shot.step)).toEqual([undefined, "run", "up", "push", "swing", undefined]);
    for (const shot of made) expect(TourShot.safeParse(shot).success).toBe(true);
  });

  it("films each kind of move its own way: a belt followed, a lift craned, a slide pushed in on, a turn circled", () => {
    expect(made.map((shot) => shot.move)).toEqual(["orbit", "slide", "crane", "push", "orbit", "pull"]);
  });

  it("says what each step does", () => {
    expect(made[2]).toMatchObject({ words: "Extends 0 → 40 mm" });
    expect(made[4]).toMatchObject({ words: "Turns 0° → 90°" });
    expect(made[0]?.words).toBe("4 things move in one cycle of 6.5 s.");
  });

  it("lasts as long as each step and a little, within the limits", () => {
    expect(made.map((shot) => shot.seconds)).toEqual([6, 5, 4, 4, 5, 7]);
  });

  it("looks square to a belt, so its slide follows it, and from the front corners in turn, a little above", () => {
    // The infeed belt runs along X, and the front is -Y.
    expect(made[1]?.from).toEqual([0, -1, 1]);
    expect(made[2]?.from).toEqual([-1, -1, 1]);
    expect(made[3]?.from).toEqual([1, -1, 1]);
  });

  it("shows a mover in its first move out from where it stands, not in one that brings it home", () => {
    const home = { id: "home", do: "move" as const, group: "lift", to: 0, profile: "smooth" as const, start: { first: true as const }, time: 1, by: "you" as const };
    const steps = [home, ...motion.steps.map((step) => (step.id === "run" ? { ...step, start: { after: "home" } } : step))];
    const shots = autoTour({ ...motion, steps }, { up: "z", front: "-y" }, timing(steps), "Infeed");
    expect(shots.find((shot) => shot.title === "Lift")?.step).toBe("up");
  });

  it("is only the whole machine when nothing moves", () => {
    expect(autoTour(EMPTY_MOTION, { up: "z", front: "-y" }, timing([]), "Empty").map((shot) => shot.title)).toEqual(["Empty"]);
  });
});

describe("the compass of sides", () => {
  it("lays the sides out as seen from above, with the front at the bottom and the top in the middle", () => {
    const sides = compass("z", "-y");
    expect(sides[7]).toEqual([0, -1, 1]);
    expect(sides[1]).toEqual([0, 1, 1]);
    expect(sides[5]).toEqual([1, 0, 1]);
    expect(sides[4]).toEqual([0, 0, 1]);
  });

  it("turns with the front, and stands on y for a machine drawn y up", () => {
    expect(compass("z", "+x")[7]).toEqual([1, 0, 1]);
    expect(compass("y", "+z")[7]).toEqual([0, 1, 1]);
  });
});
