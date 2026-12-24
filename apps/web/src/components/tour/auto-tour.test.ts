import { EMPTY_MOTION, filmOf, type MotionFile, onLine, timing, TourShot } from "@kinemate/schema";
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

  it("names every shot apart for two movers with long names that start alike, and leaves the others their ids", () => {
    const [lift, pusher, arm] = motion.groups as [MotionFile["groups"][number], MotionFile["groups"][number], MotionFile["groups"][number]];
    const [left, right] = ["outfeed-lift-clamp-cylinder-rod-left-1", "outfeed-lift-clamp-cylinder-rod-left-2"];
    const long: MotionFile = { ...motion, groups: [{ ...lift, id: left }, { ...pusher, id: right }, arm], steps: motion.steps.map((step) => (step.do === "move" ? { ...step, group: { lift: left, pusher: right }[step.group] ?? step.group } : step)) };
    const shots = autoTour(long, { up: "z", front: "-y" }, timing(motion.steps), "Infeed");
    const ids = shots.map(({ id }) => id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const shot of shots) expect(TourShot.safeParse(shot).success).toBe(true);
    // As a tour saved before calls them.
    expect(ids).toEqual(["whole", made[1]!.id, "shot-outfeed-lift-clamp-cylinder-rod-le…", "shot-outfeed-lift-clamp-cylinder-ro…-3", made[4]!.id, "cycle"]);
  });

  it("films each kind of move its own way: a belt followed, a lift craned, a slide pushed in on, a turn circled", () => {
    expect(made.map((shot) => shot.move)).toEqual(["orbit", "slide", "crane", "push", "orbit", "pull"]);
  });

  it("says what each step does", () => {
    expect(made[2]).toMatchObject({ words: "Extends 0 → 40 mm" });
    expect(made[4]).toMatchObject({ words: "Turns 0° → 90°" });
    expect(made[0]?.words).toBe("4 things move in one cycle of 6.5 s.");
  });

  it("lasts as long as each step and a little, within the limits, and a short wait for the next step more", () => {
    // The belt's shot is over at 12.5 s, and the camera ready at 14 s. The lift goes up at 15 s, in the third loop: the belt's stays half a second more.
    expect(made.map((shot) => shot.seconds)).toEqual([6, 5.5, 6, 6.5, 5, 7]);
  });

  it("stands on the tour's line from the start of the cycle, each step shown as it starts or at once while it still runs", () => {
    expect(made.map(({ at, cycle = 1 }) => [at, cycle])).toEqual([[0, 1], [1, 2], [-0.5, 3], [-0.5, 4], [-0.5, 5], [4, 6]]);
    expect(onLine(made, timing(motion.steps))).toEqual(made);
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

  /** A cycle of `length` seconds in which each lift goes up at its times, in seconds, and comes down two seconds later. */
  function lifting(ups: Record<string, number[]>, length: number, { time = 1, ...pacing }: { time?: number; within?: number } = {}) {
    const groups = Object.keys(ups).map((id) => ({ ...motion.groups[0]!, id, name: id }) as (typeof motion.groups)[number]);
    const move = (group: string, to: number, at: number) => ({ id: `${group}-${at}`, do: "move" as const, group, to, profile: "smooth" as const, start: { first: true as const, wait: at }, time, by: "you" as const });
    const steps = Object.entries(ups).flatMap(([id, times]) => times.flatMap((at) => [move(id, 40, at), move(id, 0, at + time + 1)]));
    const times = { ...timing(steps), cycle: length };
    const shots = autoTour({ belts: [], groups, steps }, { up: "z", front: "-y" }, times, "Lifts", pacing);
    return { shots, shown: shots.slice(1, -1).map(({ title }) => title), film: filmOf(shots, times) };
  }

  it("goes on to the mover whose step the camera can reach first, and skips what lies between", () => {
    const { shown, film } = lifting({ late: [50], soon: [10], next: [15] }, 60);
    expect(shown).toEqual(["soon", "next", "late"]);
    expect(film.shots.map(({ skips }) => skips)).toEqual([false, false, false, true, false]);
    expect(film.shots[3]).toMatchObject({ transition: "cut", line: 49.5 });
    // The first shot waits 2 s for the first lift. Each lift is shown for 4 s, the last after a cut, and then the whole cycle for 10 s.
    expect(film.length).toBeCloseTo(8 + 1.5 + 4 + 1.5 + 4 + 4 + 1.5 + 10);
  });

  it("shows movers that always move together once", () => {
    expect(lifting({ left: [2, 20], right: [2, 20], other: [10] }, 30).shown).toEqual(["other", "left"]);
  });

  it("shows the one that moves least often first, as the others come round again", () => {
    expect(lifting({ once: [11.5], often: [10, 20, 28] }, 30).shown).toEqual(["once", "often"]);
  });

  it("takes them as they come where that shows them all in fewer loops of the cycle", () => {
    const { shown, film } = lifting({ once: [12], often: [8, 9.5] }, 30, { time: 0.4 });
    expect(shown).toEqual(["often", "once"]);
    expect(film.shots.at(-1)!.line).toBeLessThan(30);
  });

  it("never waits long, and shows what comes only after minutes", () => {
    const { shots, shown, film } = lifting({ alone: [2], a: [200], b: [206], c: [212] }, 400);
    expect(shown).toEqual(["a", "b", "c", "alone"]);
    expect(film.length).toBeLessThan(45);
    expect(Math.max(...shots.map(({ seconds }) => seconds))).toBeLessThan(10.1);
  });

  it("gives a machine with many movers shorter shots, so they all fit", () => {
    const line = (count: number) => lifting(Object.fromEntries(Array.from({ length: count }, (_, n) => [`lift ${n}`, [10 + n * 20]])), 400, { time: 10 }).shots.slice(1, -1).map(({ seconds }) => seconds);
    expect(line(3)).toEqual([8, 8, 8]);
    expect(line(12)).toEqual(Array(12).fill(6));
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
