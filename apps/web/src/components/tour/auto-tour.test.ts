import { EMPTY_MOTION, type MotionFile, timing, TourShot, tourStart, tourTimes } from "@kinemate/schema";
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

  it("names every shot apart, whatever the movers are called", () => {
    const [lift, pusher, arm] = motion.groups as [MotionFile["groups"][number], MotionFile["groups"][number], MotionFile["groups"][number]];
    const named = { ...motion, groups: [{ ...lift, id: "whole" }, { ...pusher, id: "cycle" }, arm], steps: motion.steps.map((step) => (step.do === "move" ? { ...step, group: { lift: "whole", pusher: "cycle" }[step.group] ?? step.group } : step)) };
    const ids = autoTour(named, { up: "z", front: "-y" }, timing(motion.steps), "Infeed").map(({ id }) => id);
    expect(new Set(ids).size).toBe(ids.length);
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

  it("goes on to the mover whose step the camera can reach first, rather than wait for the cycle to come round", () => {
    // Four lifts, one after another, a second each: the camera is busy with the first while the second goes up.
    const names = ["a", "b", "c", "d"];
    const groups = names.map((id) => ({ ...motion.groups[0]!, id, name: id }) as (typeof motion.groups)[number]);
    const steps = names.map((id, at) => ({ id: `up-${id}`, do: "move" as const, group: id, to: 40, profile: "smooth" as const, start: at === 0 ? { first: true as const } : { after: `up-${names[at - 1]}` }, time: at === 3 ? 5 : 1, by: "you" as const }));
    const [times, machine] = [timing(steps), { belts: [], groups, steps }];
    const shots = autoTour(machine, { up: "z", front: "-y" }, times, "Lifts");
    expect(shots.slice(1, -1).map((shot) => shot.title)).toEqual(["a", "d", "b", "c"]);
    const inOrder = [0, 1, 3, 4, 2, 5].map((at) => shots[at]!);
    expect(tourTimes(shots, times, tourStart(shots, times)).length).toBeLessThan(tourTimes(inOrder, times, tourStart(inOrder, times)).length);
  });

  /** A cycle of `length` seconds in which each lift goes up at its times, in seconds, and comes down two seconds later. */
  function lifting(ups: Record<string, number[]>, length: number) {
    const groups = Object.keys(ups).map((id) => ({ ...motion.groups[0]!, id, name: id }) as (typeof motion.groups)[number]);
    const move = (group: string, to: number, at: number) => ({ id: `${group}-${at}`, do: "move" as const, group, to, profile: "smooth" as const, start: { first: true as const, wait: at }, time: 1, by: "you" as const });
    const steps = Object.entries(ups).flatMap(([id, times]) => times.flatMap((at) => [move(id, 40, at), move(id, 0, at + 2)]));
    const times = { ...timing(steps), cycle: length };
    const shots = autoTour({ belts: [], groups, steps }, { up: "z", front: "-y" }, times, "Lifts");
    return { times, shots, shown: shots.slice(1, -1).map(({ title }) => title) };
  }
  /** How long each shot stays past its own length, in seconds. */
  const waits = ({ shots, times }: ReturnType<typeof lifting>) => tourTimes(shots, times, tourStart(shots, times)).shots.map(({ arrive, end }, at) => end - arrive - shots[at]!.seconds);

  it("shows movers that always move together once", () => {
    expect(lifting({ left: [2, 20], right: [2, 20], other: [10] }, 30).shown).toEqual(["left", "other"]);
  });

  it("shows the one that moves least often first, as the others come round again", () => {
    expect(lifting({ first: [1], often: [7, 17, 27], once: [9] }, 30).shown).toEqual(["first", "once", "often"]);
  });

  it("fills a wait with the whole machine or a mover seen before, so no shot stays much longer than it is meant to", () => {
    const tour = lifting({ first: [2], second: [24] }, 60);
    expect(tour.shown).toEqual(["first", "Lifts", "second"]);
    expect(Math.max(...waits(tour))).toBeLessThan(4.6);
    expect(tour.shots[2]).toMatchObject({ move: "orbit" });
    expect(tour.shots[2]!.step).toBeUndefined();
  });

  it("starts where it can show the most, and leaves out what comes only after minutes", () => {
    const tour = lifting({ alone: [2], a: [200], b: [206], c: [212] }, 400);
    expect(tour.shown).toEqual(["a", "b", "c"]);
    expect(Math.max(...waits(tour))).toBeLessThan(4.6);
  });

  it("leaves movers out that don't fit in the time it is given, but always shows one", () => {
    const within = (seconds: number) => autoTour(motion, { up: "z", front: "-y" }, timing(motion.steps), "Infeed", { within: seconds }).map((shot) => shot.title);
    expect(within(1)).toEqual(["Infeed", "Infeed belt", "One full cycle"]);
    expect(within(60)).toHaveLength(6);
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
