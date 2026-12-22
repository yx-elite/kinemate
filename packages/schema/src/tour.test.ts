import { describe, expect, test } from "vitest";
import { SuggestedTour, Tour } from "./look.ts";
import { arriveFor, shotAt, TOUR_FADE, TOUR_GLIDE, TOUR_SETTLE, tourStart, tourTimes } from "./tour.ts";

/** A cycle of 10 s: the lift starts at 2 s, the stopper at 6 s. */
const timing = {
  cycle: 10,
  times: new Map([
    ["lift", { start: 2, end: 4 }],
    ["stop", { start: 6, end: 7 }],
  ]),
};

describe("tour times", () => {
  test("a shot of a step gets there just before its step starts, and the shot before it stays until the camera must leave", () => {
    const { shots, length } = tourTimes([{ seconds: 5 }, { seconds: 2.5, step: "lift" }, { seconds: 4, step: "stop" }], timing);
    // The opening ends at 5 s, past the lift's start at 2 s: its shot gets there in the next loop, at 11.5 s.
    expect(shots[0]).toEqual({ start: 0, arrive: 0, end: 11.5 - TOUR_GLIDE });
    expect(shots[1]).toEqual({ start: 11.5 - TOUR_GLIDE, arrive: 11.5, end: 14 });
    // The stopper starts at 16 s, and the camera can be there at 15.5 s.
    expect(shots[2]).toEqual({ start: 14, arrive: 15.5, end: 19.5 });
    expect(length).toBe(19.5);
  });

  test("a shot too late for its step waits for the next loop, but joins a long move while a second of it is left", () => {
    const long = { cycle: 10, times: new Map([["run", { start: 2, end: 8 }]]) };
    // Ready at 6.5 s, inside the belt's run until 7 s: it joins at once.
    expect(tourTimes([{ seconds: 5 }, { seconds: 4, step: "run" }], long).shots[1]!.arrive).toBe(6.5);
    // Ready at 7.5 s, too late for this run: it gets there before the next one starts.
    expect(tourTimes([{ seconds: 6 }, { seconds: 4, step: "run" }], long).shots[1]!.arrive).toBe(11.5);
  });

  test("the camera gets to a step in the first loop it can, counted on from loop to loop", () => {
    const lift = { start: 2, end: 4 };
    expect(arriveFor(lift, 0, 10)).toBe(2 - TOUR_SETTLE);
    // The lift is still under way for a second or more: it joins at once.
    expect(arriveFor(lift, 2.5, 10)).toBe(2.5);
    expect(arriveFor(lift, 3.5, 10)).toBe(12 - TOUR_SETTLE);
    expect(arriveFor(lift, 25, 10)).toBe(32 - TOUR_SETTLE);
  });

  test("starting the cycle where tourStart says leaves no wait before the first shot of a step", () => {
    const shots = [{ seconds: 5 }, { seconds: 3, step: "lift" }, { seconds: 1, step: "stop" }];
    const from = tourStart(shots, timing);
    const times = tourTimes(shots, timing, from);
    expect(times.shots[0]).toEqual({ start: 0, arrive: 0, end: 5 });
    expect(times.shots[1]).toEqual({ start: 5, arrive: 5 + TOUR_GLIDE, end: 5 + TOUR_GLIDE + 3 });
    // The playhead is half a second before the lift's start when its shot gets there.
    expect((from + times.shots[1]!.arrive) % timing.cycle).toBeCloseTo(2 - TOUR_SETTLE);
    expect((from + times.shots[2]!.arrive) % timing.cycle).toBeCloseTo(6);
  });

  test("shots of no step, or of a step the cycle lacks, follow one another at once", () => {
    const { shots, length } = tourTimes([{ seconds: 5 }, { seconds: 4, step: "gone" }, { seconds: 6 }], timing);
    expect(shots).toEqual([
      { start: 0, arrive: 0, end: 5 },
      { start: 5, arrive: 5 + TOUR_GLIDE, end: 9 + TOUR_GLIDE },
      { start: 9 + TOUR_GLIDE, arrive: 9 + 2 * TOUR_GLIDE, end: 15 + 2 * TOUR_GLIDE },
    ]);
    expect(length).toBe(15 + 2 * TOUR_GLIDE);
  });

  test("a cut takes no time and a fade takes its own, and the shot before stays until it starts", () => {
    const { shots, length } = tourTimes([{ seconds: 5 }, { seconds: 4, transition: "cut" }, { seconds: 3, step: "stop", transition: "fade" }], timing);
    // The cut is there at once. The stopper starts at 6 s, past by 9 s: the fade ends just before it
    // starts in the next loop, at 15.5 s, and the cut shot stays until the fade begins.
    expect(shots[1]).toEqual({ start: 5, arrive: 5, end: 15.5 - TOUR_FADE });
    expect(shots[2]).toEqual({ start: 15.5 - TOUR_FADE, arrive: 15.5, end: 18.5 });
    expect(length).toBe(18.5);
    // The tour starts with the cycle where the first shot of a step needs no wait, its cut included.
    expect(tourStart([{ seconds: 5 }, { seconds: 3, step: "lift", transition: "cut" }], timing)).toBeCloseTo(2 - TOUR_SETTLE - 5 + timing.cycle);
  });

  test("a machine with no cycle plays its shots one after another", () => {
    expect(tourTimes([{ seconds: 4, step: "lift" }, { seconds: 4, step: "stop" }], { cycle: 0, times: new Map() }).length).toBe(8 + TOUR_GLIDE);
    expect(tourStart([{ seconds: 4, step: "lift" }], { cycle: 0, times: new Map() })).toBe(0);
  });

  test("the shot at a time is the one the camera is on or going to", () => {
    const times = tourTimes([{ seconds: 5 }, { seconds: 4 }], timing);
    expect([0, 4.9, 5, 10.4, 99].map((t) => shotAt(times, t))).toEqual([0, 0, 1, 1, 1]);
  });
});

describe("tour shapes", () => {
  const shot = { title: "Pop-up lift", words: "It lifts the pallet off the belt.", parts: ["Lift:1"], from: [0, -1, 1], move: "crane", step: "lift", seconds: 5 };

  test("a kept tour has ids, and Kinora's suggestion two shots or more without them", () => {
    expect(Tour.safeParse({ look: "callout", shots: [{ ...shot, id: "a" }] }).success).toBe(true);
    expect(Tour.safeParse({ look: "film" }).success).toBe(false);
    expect(SuggestedTour.safeParse([shot, { ...shot, parts: undefined, step: undefined, move: "orbit" }]).success).toBe(true);
    expect(SuggestedTour.safeParse([shot]).success).toBe(false);
  });

  test("a shot looks from some side, for a sensible time", () => {
    expect(SuggestedTour.safeParse([shot, { ...shot, from: [0, 0, 0] }]).success).toBe(false);
    expect(SuggestedTour.safeParse([shot, { ...shot, seconds: 1 }]).success).toBe(false);
    expect(SuggestedTour.safeParse([shot, { ...shot, move: "zoom" }]).success).toBe(false);
    // What a shot draws see-through: the parts in the way, or chosen parts, and nothing else.
    expect(SuggestedTour.safeParse([shot, { ...shot, seeThrough: "auto" }]).success).toBe(true);
    expect(SuggestedTour.safeParse([shot, { ...shot, seeThrough: ["Line/Guard:1"] }]).success).toBe(true);
    expect(SuggestedTour.safeParse([shot, { ...shot, seeThrough: "yes" }]).success).toBe(false);
    expect(SuggestedTour.safeParse([shot, { ...shot, seeThrough: [] }]).success).toBe(false);
  });
});
