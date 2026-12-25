import { describe, expect, test } from "vitest";
import { CameraLine, type ShotEnds, SuggestedTour, Tour, type TourShot } from "./look.ts";
import { againOf, arriveFor, blocksOf, cameraLineOf, filmAt, filmOf, goInto, lineAt, onLine, paced, playFrom, playheadAt, putAt, shotAt, TOUR_FADE, TOUR_GLIDE, TOUR_SETTLE } from "./tour.ts";

/** A cycle of 10 s: the lift starts at 2 s, the stopper at 6 s. */
const timing = {
  cycle: 10,
  times: new Map([
    ["lift", { start: 2, end: 4 }],
    ["stop", { start: 6, end: 7 }],
  ]),
};
/** A cycle of a minute in which only the lift moves, from 30 s. */
const slow = { cycle: 60, times: new Map([["lift", { start: 30, end: 32 }]]) };
const still = { cycle: 0, times: new Map() };
type Shot = Pick<TourShot, "seconds" | "step" | "transition" | "at" | "cycle">;
const spots = (shots: readonly Shot[], cycle = timing) => blocksOf(shots, cycle).map(({ from, to }) => [from, to]);
const times = (shots: readonly Shot[], cycle = timing) => filmOf(shots, cycle).shots.map(({ start, arrive, end }) => [start, arrive, end]);

describe("where a shot stands", () => {
  test("the camera gets to a step in the first loop it can, counted on from loop to loop", () => {
    const lift = { start: 2, end: 4 };
    expect(arriveFor(lift, 0, 10)).toBe(2 - TOUR_SETTLE);
    // The lift is still under way for a second or more: it joins at once.
    expect(arriveFor(lift, 2.5, 10)).toBe(2.5);
    expect(arriveFor(lift, 3.5, 10)).toBe(12 - TOUR_SETTLE);
    expect(arriveFor(lift, 25, 10)).toBe(32 - TOUR_SETTLE);
    // One that wants to be there a second into the move waits for that.
    expect(arriveFor(lift, 0, 10, 1)).toBe(3);
    expect(arriveFor(lift, 3.5, 10, 1)).toBe(13);
  });

  test("it is counted from its step's start or the loop's, in the loop it says, the first when it says none", () => {
    expect(spots([{ seconds: 2, at: 1 }, { seconds: 2, step: "stop", at: -0.5 }, { seconds: 2, step: "lift", at: 1, cycle: 3 }])).toEqual([[1, 3], [5.5, 7.5], [23, 25]]);
    expect(putAt({ seconds: 2, step: "lift" }, 23, timing)).toEqual({ seconds: 2, step: "lift", at: 1, cycle: 3 });
    // Half a second before its step is that step's loop, also for a step at the very start.
    expect(putAt({ seconds: 2, step: "lift" }, 11.5, timing)).toMatchObject({ at: -0.5, cycle: 2 });
    expect(putAt({ seconds: 2 }, 20, timing)).toMatchObject({ at: 0, cycle: 3 });
    // Earlier still is before the first step's start, not in a loop before the first.
    expect(putAt({ seconds: 2, step: "stop" }, 0, timing)).toEqual({ seconds: 2, step: "stop", at: -6 });
  });

  test("a shot that stands there already stays the same one, so its picture does too", () => {
    const shots = [{ seconds: 2, at: 1 }, { seconds: 2, step: "lift", at: 1, cycle: 3 }];
    onLine(shots, timing).forEach((shot, at) => expect(shot).toBe(shots[at]));
  });
});

describe("a tour whose shots don't say where they stand", () => {
  test("opens so that the shot of the first step is on time, and the next step waits for the first loop with time to come", () => {
    const placed = onLine([{ seconds: 5 }, { seconds: 2.5, step: "lift" }, { seconds: 4, step: "stop" }], slow);
    // The lift starts at 30 s: the camera is there at 29.5 s, and sets off for it at 28 s. The slow cycle has no stopper: that shot follows.
    expect(placed).toEqual([{ seconds: 5, at: 23 }, { seconds: 2.5, step: "lift", at: -0.5 }, { seconds: 4, at: 33.5 }]);
    expect(spots(placed, slow)).toEqual([[23, 28], [29.5, 32], [33.5, 37.5]]);
  });

  test("gets a shorter opening when the first step comes too soon, or shows it in the next loop when hardly anything would be left", () => {
    const from = (start: number) => ({ cycle: 10, times: new Map([["lift", { start, end: start + 1 }]]) });
    const shots: Shot[] = [{ seconds: 7 }, { seconds: 3, step: "lift" }];
    expect(onLine(shots, from(8))).toEqual([{ seconds: 6, at: 0 }, { seconds: 3, step: "lift", at: -0.5 }]);
    // A cut into the lift leaves the opening its time.
    expect(onLine([shots[0]!, { ...shots[1]!, transition: "cut" }], from(8))[0]).toEqual({ seconds: 7, at: 0.5 });
    expect(onLine(shots, from(4))).toEqual([{ seconds: 7, at: 0 }, { seconds: 3, step: "lift", at: -0.5, cycle: 2 }]);
  });

  test("joins a long move while a second of it is left, and else waits for the next loop", () => {
    const long = { cycle: 10, times: new Map([["run", { start: 0, end: 7 }]]) };
    // Ready at 5.5 s, with a second and a half of the run to come.
    expect(spots([{ seconds: 4 }, { seconds: 4, step: "run" }], long)[1]).toEqual([5.5, 9.5]);
    expect(spots([{ seconds: 5 }, { seconds: 4, step: "run" }], long)[1]).toEqual([9.5, 13.5]);
  });

  test("starts before the cycle does when its first shot is of a step at the start", () => {
    const start = { cycle: 10, times: new Map([["run", { start: 0, end: 4 }]]) };
    expect(onLine([{ seconds: 4, step: "run" }], start)).toEqual([{ seconds: 4, step: "run", at: -0.5 }]);
    expect(playheadAt(-0.5, 10)).toBe(0);
  });

  test("plays its shots one after another on a machine with no cycle, and none says a place", () => {
    const shots = [{ seconds: 4, step: "lift", at: 3 }, { seconds: 4 }];
    expect(onLine(shots, still)).toEqual(shots);
    expect(times(shots, still)).toEqual([[0, 0, 4], [4, 4 + TOUR_GLIDE, 8 + TOUR_GLIDE]]);
  });

  test("a shot whose step is gone from the cycle follows the one before it, wherever it stood, and stays there with no step", () => {
    const shots = [{ seconds: 4, at: 0 }, { seconds: 2, step: "gone", at: 7, cycle: 4 }, { seconds: 2, at: 1, cycle: 2 }];
    expect(spots(shots)).toEqual([[0, 4], [5.5, 7.5], [11, 13]]);
    expect(onLine(shots, timing)[1]).toEqual({ seconds: 2, at: 5.5 });
  });
});

describe("shots that would overlap", () => {
  test("a later one, with its way in, cuts the one before it short", () => {
    expect(spots([{ seconds: 9, at: 0 }, { seconds: 3, at: 5 }])).toEqual([[0, 5 - TOUR_GLIDE], [5, 8]]);
    expect(spots([{ seconds: 9, at: 0 }, { seconds: 3, at: 5, transition: "cut" }])[0]).toEqual([0, 5]);
  });

  test("one with nothing left is covered, out of the film, and the one before it stays for its own time", () => {
    const shots = [{ seconds: 3, at: 0 }, { seconds: 3, at: 5 }, { seconds: 3, at: 6 }];
    expect(blocksOf(shots, timing).map(({ to, covered }) => [to, covered])).toEqual([[3, false], [8, true], [9, false]]);
    expect(filmOf(shots, timing).shots.map(({ shot }) => shot)).toEqual([shots[0], shots[2]]);
  });
});

describe("the film of a tour", () => {
  test("stays on a shot for up to a second more until the camera must set out for the next, and the cycle plays on", () => {
    const { shots, length } = filmOf([{ seconds: 3, at: 0 }, { seconds: 4, at: 5.5 }], timing);
    expect(shots.map(({ start, arrive, end, skips }) => [start, arrive, end, skips])).toEqual([[0, 0, 4, false], [4, 5.5, 9.5, false]]);
    expect(length).toBe(9.5);
    for (const t of [0, 3.9, 4.7, 9]) expect(lineAt(shots, t)).toBeCloseTo(t);
  });

  test("skips a longer gap with a cut, as the camera can't glide while the machine jumps", () => {
    const { shots, length } = filmOf([{ seconds: 3, at: 0 }, { seconds: 4, at: 8 }], timing);
    expect(shots[1]).toMatchObject({ start: 3, arrive: 3, end: 7, line: 8, skips: true, transition: "cut" });
    expect(length).toBe(7);
    expect([2.9, 3, 5.5].map((t) => playheadAt(lineAt(shots, t), 10))).toEqual([2.9, 8, 0.5]);
  });

  test("skips with a fade when the next shot fades in: half of it over the shot before, half over the next", () => {
    const { shots } = filmOf([{ seconds: 3, at: 0 }, { seconds: 4, at: 8, transition: "fade" }], timing);
    expect(shots[1]).toMatchObject({ start: 3, arrive: 3 + TOUR_FADE, skips: true, transition: "fade" });
    expect(lineAt(shots, 3.25)).toBeCloseTo(3.25);
    expect(lineAt(shots, 3.75)).toBeCloseTo(7.75);
  });

  test("a shot runs on over the end of the cycle", () => {
    const { shots } = filmOf([{ seconds: 15, at: 8 }], timing);
    expect([0, 3, 14].map((t) => playheadAt(lineAt(shots, t), 10))).toEqual([8, 1, 2]);
  });

  test("the shot at a time is the one the camera is on or going to", () => {
    const { shots } = filmOf([{ seconds: 5 }, { seconds: 4 }], timing);
    expect([0, 4.9, 5, 10.4, 99].map((t) => shotAt(shots, t))).toEqual([0, 0, 1, 1, 1]);
  });

  test("a tour of no shots is no film", () => {
    expect(filmOf([], timing)).toEqual({ shots: [], length: 0 });
  });

  test("with nothing skipped, the shot before holds still over a long gap, and the next is gone into as it says", () => {
    const gap: Shot[] = [{ seconds: 3, at: 0 }, { seconds: 4, at: 8 }];
    const { shots, length } = filmOf(gap, timing, { skips: false });
    expect(shots[0]).toMatchObject({ end: 6.5, done: 3 });
    expect(shots[1]).toMatchObject({ start: 6.5, arrive: 8, done: 12, skips: false, transition: "glide" });
    // The second loop, which the last shot runs into, plays to its end.
    expect(length).toBe(20);
    for (const t of [0, 5, 7, 11, 19]) expect(lineAt(shots, t)).toBeCloseTo(t);
    // A short wait is no gap: the move takes it, as ever.
    expect(filmOf([{ seconds: 3, at: 0 }, { seconds: 4, at: 5.5 }], timing, { skips: false }).shots[0]).toMatchObject({ end: 4, done: 4 });
  });

  test("with nothing skipped, the film opens with the cycle, on the first shot", () => {
    const { shots, length } = filmOf([{ seconds: 3, at: 4 }], timing, { skips: false });
    expect(shots[0]).toMatchObject({ start: 0, arrive: 4, done: 7, end: 10 });
    expect(length).toBe(10);
    expect(lineAt(shots, 1)).toBe(1);
  });
});

describe("what a film shows where the line stands", () => {
  // From 1 s to 4 s, a gap, then from 8 s after a fade, and one more that follows with a glide.
  const { shots } = filmOf([{ seconds: 3, at: 1 }, { seconds: 2, at: 8, transition: "fade" }, { seconds: 2, at: 1.5, cycle: 2 }], timing);
  const seen = (line: number) => filmAt(shots, line);

  test("is the moment the film shows it, also on the way into a shot, and across the end of the cycle", () => {
    expect(seen(2.5)).toEqual({ shot: 0, t: 1.5, gap: false });
    expect(seen(9)).toEqual({ shot: 1, t: 5, gap: false });
    expect(seen(10.75)).toEqual({ shot: 2, t: 6.75, gap: false });
    for (const line of [1, 3.2, 8.4, 10.3, 13]) expect(lineAt(shots, seen(line).t)).toBeCloseTo(line);
  });

  test("a fade over a skip lies before its shot", () => {
    expect(seen(7.25)).toEqual({ shot: 1, t: 3.25, gap: false });
    expect(seen(7.75)).toEqual({ shot: 1, t: 3.75, gap: false });
  });

  test("in a gap the last picture holds, and before the first shot its first", () => {
    expect(seen(0)).toEqual({ shot: 0, t: 0, gap: true });
    expect(seen(5)).toEqual({ shot: 0, t: 2.999, gap: true });
    expect(seen(19)).toEqual({ shot: 2, t: 9.499, gap: true });
    expect(filmAt([], 3)).toEqual({ shot: 0, t: 0, gap: true });
  });

  test("it plays on from there, from a gap at the next shot, and from the start after the last", () => {
    expect([2.5, 0, 5, 19].map((line) => playFrom(shots, line))).toEqual([1.5, 0, 3, 0]);
  });
});

describe("a film that goes round again", () => {
  const again = (shots: Shot[], cycle = timing) => againOf(filmOf(shots, cycle), cycle.cycle);

  test("fades back to its first shot, and the cycle jumps with it", () => {
    expect(again([{ seconds: 5, at: 0 }])).toEqual({ leaves: 5, transition: "fade", skips: true, line: 0 });
  });

  test("goes on as the first shot says where its end meets that shot's place in the next loop", () => {
    // Off at 8.5 s, gliding: there as the next loop starts.
    expect(again([{ seconds: 8.5, at: 0 }])).toEqual({ leaves: 8.5, transition: "glide", skips: false, line: 10 });
    // Off up to a second later, as within the film.
    expect(again([{ seconds: 8, at: 0 }])).toMatchObject({ leaves: 8.5, skips: false });
    // A shot to the very end makes way for the glide.
    expect(again([{ seconds: 10, at: 0 }])).toMatchObject({ leaves: 8.5, skips: false });
    expect(again([{ seconds: 10, at: 0, transition: "cut" }])).toMatchObject({ leaves: 10, transition: "cut", skips: false });
    // Over at 11.5 s, and the first shot stands at 12 s in the next loop: off at 10.5 s.
    expect(again([{ seconds: 4, at: 2 }, { seconds: 4, at: 7.5 }])).toEqual({ leaves: 8.5, transition: "glide", skips: false, line: 12 });
  });

  test("goes on with no jump on a machine with no cycle", () => {
    expect(again([{ seconds: 5 }], still)).toMatchObject({ leaves: 5, transition: "glide", skips: false });
  });
});

describe("the way into a shot, changed", () => {
  const shots: Shot[] = [{ seconds: 4, at: 0 }, { seconds: 2, at: 5.5 }];

  test("a cut leaves its time to the shot before, so the cycle never jumps for it, and a glide takes it back", () => {
    const cut = goInto(shots, 1, "cut", timing);
    expect(cut).toEqual([{ seconds: 5.5, at: 0 }, { seconds: 2, at: 5.5, transition: "cut" }]);
    expect(filmOf(cut, timing).length).toBe(filmOf(shots, timing).length);
    expect(goInto(cut, 1, "glide", timing)[0]).toEqual(shots[0]);
  });

  test("the shot before keeps its length when the cycle skips to this one, or when hardly anything would be left", () => {
    expect(goInto([shots[0]!, { seconds: 2, at: 9 }], 1, "fade", timing)[0]).toBe(shots[0]);
    const tight = [{ seconds: 2, at: 0 }, { seconds: 2, at: 2, transition: "cut" as const }];
    expect(goInto(tight, 1, "glide", timing)[0]).toBe(tight[0]);
  });
});

describe("a tour with longer or shorter shots", () => {
  const shots: Shot[] = [{ seconds: 3, at: 0 }, { seconds: 2, step: "stop", at: 0.25 }, { seconds: 2, at: 9.75 }, { seconds: 2, at: 0, cycle: 3 }];

  test("is as it was at its own speed", () => {
    expect(paced(shots, 1, timing)).toEqual(shots);
  });

  test("shows each step at the same moment of it, in the first loop it can, and the others after it or where they were", () => {
    // The first shot, twice as long, still ends before the stopper; the third follows at once, and the last keeps its place.
    expect(paced(shots, 2, timing)).toEqual([
      { seconds: 6, at: 0 },
      { seconds: 4, step: "stop", at: 0.25, cycle: 2 },
      { seconds: 4, at: 1.75, cycle: 3 },
      { seconds: 4, at: 7.25, cycle: 3 },
    ]);
    expect(paced(shots, 0.5, timing)[3]).toMatchObject({ seconds: 1, at: 0, cycle: 3 });
  });
});

describe("the camera line, as Kinora reads it", () => {
  const cycle = { cycle: 20, times: new Map([["lift", { start: 8, end: 12 }]]) };
  const shot = (id: string, rest: Partial<TourShot>): TourShot => ({ id, title: id, from: [1, 0, 0], move: "hold", seconds: 4, at: 0, ...rest });
  const ends: ShotEnds = { start: { position: [4000, 0, 0], target: [0, 0, 0] }, end: { position: [3000, 0, 0], target: [0, 0, 0] } };
  const line = (shots: TourShot[], more: Partial<Parameters<typeof cameraLineOf>[2]> = {}) => cameraLineOf(shots, cycle, { made: false, ...more });

  test("numbers the shots, and says when each shows in its loop, and where no shot does", () => {
    const read = line([shot("open", {}), shot("lift", { step: "lift", at: -0.5 }), shot("late", { at: 2, cycle: 2 })]);
    expect(CameraLine.safeParse(read).success).toBe(true);
    expect(read.shots.map(({ number, id, cycle, starts, ends }) => [number, id, cycle, starts, ends])).toEqual([
      [1, "open", 1, 0, 4],
      [2, "lift", 1, 7.5, 11.5],
      [3, "late", 2, 2, 6],
    ]);
    expect(read.gaps).toEqual([
      { cycle: 1, from: 4, to: 6 },
      { cycle: 1, from: 11.5, to: 20.5 },
      { cycle: 2, from: 6, to: 20 },
    ]);
  });

  test("says what the film skips before its first shot, which it starts with", () => {
    expect(line([shot("lift", { step: "lift", at: -0.5 })]).gaps).toEqual([{ cycle: 1, from: 0, to: 7.5 }, { cycle: 1, from: 11.5, to: 20 }]);
    expect(line([shot("open", { at: 1, seconds: 19 })]).gaps).toEqual([]);
  });

  test("ends a shot as the film leaves it: it stays on over a gap of up to a second", () => {
    const read = line([shot("open", { seconds: 5 }), shot("lift", { step: "lift", at: -0.5 })]);
    expect(read.shots[0]).toMatchObject({ seconds: 5, starts: 0, ends: 6 });
    expect(read.gaps).toEqual([{ cycle: 1, from: 11.5, to: 20 }]);
  });

  test("marks a shot that a later one covers", () => {
    const read = line([shot("open", { at: 1 }), shot("over", { at: 1.5, seconds: 18 })]);
    expect(read.shots.map(({ id, hidden }) => [id, hidden])).toEqual([["open", true], ["over", undefined]]);
  });

  test("says where a camera stood only while the shot is framed as the page showed it", () => {
    const sent = { tour: { id: "film", name: "Film" }, shots: [shot("open", {}), shot("lift", { step: "lift", at: -0.5 })], shown: { open: ends, lift: ends } };
    const read = line([shot("open", { seconds: 6 }), shot("lift", { step: "lift", at: -0.5, from: [0, 1, 0] })], { made: true, sent });
    expect(read.made).toBe(true);
    expect(read.shots.map(({ shown }) => shown)).toEqual([ends, undefined]);
  });
});

describe("tour shapes", () => {
  const shot = { title: "Pop-up lift", words: "It lifts the pallet off the belt.", parts: ["Lift:1"], from: [0, -1, 1], move: "crane", step: "lift", seconds: 5 };

  test("a kept tour has ids, and Kinora's suggestion two shots or more without them", () => {
    expect(Tour.safeParse({ id: "film", look: "callout", shots: [{ ...shot, id: "a" }] }).success).toBe(true);
    expect(Tour.safeParse({ id: "film", look: "film" }).success).toBe(false);
    expect(SuggestedTour.safeParse([shot, { ...shot, parts: undefined, step: undefined, move: "orbit" }]).success).toBe(true);
    expect(SuggestedTour.safeParse([shot]).success).toBe(false);
    // A kept shot may stay for minutes, and stand before its step in a later loop.
    const kept = (more: object) => Tour.safeParse({ id: "film", shots: [{ ...shot, id: "a", ...more }] }).success;
    expect([{ seconds: 1 }, { seconds: 600, at: -2.5, cycle: 3 }].map(kept)).toEqual([true, true]);
    expect([{ seconds: 0.5 }, { cycle: 0 }, { cycle: 1.5 }].map(kept)).toEqual([false, false, false]);
  });

  test("a shot looks from some side, for a sensible time", () => {
    expect(SuggestedTour.safeParse([shot, { ...shot, from: [0, 0, 0] }]).success).toBe(false);
    expect(SuggestedTour.safeParse([shot, { ...shot, seconds: 1 }]).success).toBe(false);
    expect(SuggestedTour.safeParse([shot, { ...shot, move: "zoom" }]).success).toBe(false);
    expect(SuggestedTour.safeParse([shot, { ...shot, move: "hold" }]).success).toBe(true);
    // What a shot draws see-through: the parts in the way, or chosen parts, and nothing else.
    expect(SuggestedTour.safeParse([shot, { ...shot, seeThrough: "auto" }]).success).toBe(true);
    expect(SuggestedTour.safeParse([shot, { ...shot, seeThrough: ["Line/Guard:1"] }]).success).toBe(true);
    expect(SuggestedTour.safeParse([shot, { ...shot, seeThrough: "yes" }]).success).toBe(false);
    expect(SuggestedTour.safeParse([shot, { ...shot, seeThrough: [] }]).success).toBe(false);
  });
});
