import { blocksOf, dollyOf, onLine, type TourShot } from "@kinemate/schema";
import { describe, expect, it } from "vitest";
import { shot, timing } from "./test-shots";
import { addShot, changeShot, piecesIn, placeShot, roomAt, roomForCopy, sameShots, snapsOf, snapTo, splitAt, splitShot, withSteps } from "./tour-edits";

/** The whole machine to 6 s, the lift from 7.5 to 11.5 s, the pusher from 13.5 to 17.5 s, and the end from 19 to 24 s, in the next loop. */
const shots = onLine([shot("whole", 6), shot("lift", 4, { step: "up" }), shot("pusher", 4, { step: "push" }), shot("end", 5)], timing);
const spots = (list: readonly TourShot[]) => blocksOf(list, timing).map(({ shot: { id }, from, to, covered }) => [id, from, to, ...(covered ? ["covered"] : [])]);

describe("a shot dragged on the line", () => {
  it("lands where you put it, and every other one stays the same", () => {
    const next = placeShot(shots, "lift", { from: 8.2 }, timing);
    expect(next[1]).toMatchObject({ id: "lift", step: "up", at: 0.2, seconds: 4 });
    expect([0, 2, 3].map((at) => next[at] === shots[at])).toEqual([true, true, true]);
  });

  it("past another one it changes places with it, and into the next loop", () => {
    expect(spots(placeShot(shots, "whole", { from: 26 }, timing))).toEqual([["lift", 7.5, 11.5], ["pusher", 13.5, 17.5], ["end", 19, 24], ["whole", 26, 32]]);
  });

  it("cuts the one before it short, and covers it when nothing of it is left", () => {
    expect(spots(placeShot(shots, "pusher", { from: 10 }, timing)).slice(1, 3)).toEqual([["lift", 7.5, 8.5], ["pusher", 10, 14]]);
    expect(spots(placeShot(shots, "pusher", { from: 8 }, timing)).slice(1, 3)).toEqual([["lift", 7.5, 11.5, "covered"], ["pusher", 8, 12]]);
  });

  it("is stretched at either end, never shorter than a second", () => {
    expect(spots(placeShot(shots, "lift", { from: 6.5, to: 11.5 }, timing)).slice(0, 2)).toEqual([["whole", 0, 5], ["lift", 6.5, 11.5]]);
    expect(placeShot(shots, "lift", { from: 7.5, to: 7.6 }, timing)[1]!.seconds).toBe(1);
    // The pusher starts at 13.5 s, a glide after 12 s.
    expect(placeShot(shots, "lift", { from: 7.5, to: 19 }, timing)[1]!.seconds).toBe(4.5);
  });

  it("moves on from a step that is gone, and leaves the others where they show", () => {
    const list = onLine([shot("a", 4, { at: 0 }), shot("lost", 2, { step: "gone", at: -0.5 }), shot("c", 4, { at: 12 })], timing);
    expect(spots(list)[1]).toEqual(["lost", 5.5, 7.5]);
    expect(spots(placeShot(list, "lost", { from: 7 }, timing))[1]).toEqual(["lost", 7, 9]);
    // Without its step it no longer follows the first one about.
    expect(spots(placeShot(list, "a", { from: 9 }, timing))[0]).toEqual(["lost", 5.5, 7.5]);
  });

  it("can't have its start pulled past where the shot before it starts", () => {
    expect(snapsOf(shots, "pusher", timing).first).toBe(7.5);
    // The first one can start as early as a shot of a step at the very start.
    expect(snapsOf(shots, "whole", timing).first).toBe(-0.5);
  });

  it("snaps to its step, to the shots beside it and to the playhead", () => {
    const { starts, ends } = snapsOf(shots, "lift", timing, [3]);
    // Half a second before its step, and a glide after the first shot ends.
    expect(starts).toEqual(expect.arrayContaining([0, 7.5, 27.5, 3]));
    // Where the camera sets off for the pusher.
    expect(ends).toEqual(expect.arrayContaining([12, 20, 3]));
    expect([snapTo(7.8, starts, 0.5), snapTo(9, starts, 0.5), snapTo(1, [], 1)]).toEqual([7.5, null, null]);
  });
});

describe("a change that is an undo step of its own", () => {
  it("adds or removes a shot, or a point of a walk, and does not only move one", () => {
    const at = (x: number) => ({ at: [x, 0, 0] as [number, number, number] });
    const walks = (...points: number[]) => [...shots, shot("walk", 4, { camera: { points: points.map(at), eye: 1600 } })];
    expect(piecesIn(shots)).toBe(4);
    expect(piecesIn(walks(0, 1))).toBe(piecesIn(walks(0, 5)));
    expect(piecesIn(walks(0, 1, 2))).not.toBe(piecesIn(walks(0, 1)));
    expect(piecesIn(shots.slice(1))).not.toBe(piecesIn(shots));
  });
});

describe("a new shot", () => {
  it("runs from the playhead to where the camera sets off for the next one, and the shot it lands in ends there", () => {
    expect(roomAt(shots, 9, timing)).toEqual({ from: 9, to: 12 });
    const next = addShot(shots, shot("new", 5), { from: 9, to: 12 }, timing);
    expect(spots(next).slice(1, 3)).toEqual([["lift", 7.5, 9], ["new", 9, 12]]);
    expect(next.find(({ id }) => id === "new")).toMatchObject({ transition: "cut", at: 9, seconds: 3 });
  });

  it("leaves a second of the shot it lands in, takes the rest of the cycle after the last, and needs a second itself", () => {
    expect(roomAt(shots, 7.5, timing)).toEqual({ from: 8.5, to: 12 });
    expect(roomAt(shots, 30, timing)).toEqual({ from: 30, to: 40 });
    expect(roomAt(shots, 11.4, timing)).toBeNull();
    expect(roomAt(shots, 12.5, timing)).toBeNull();
    expect(roomAt([], 15, timing)).toEqual({ from: 15, to: 20 });
    expect(roomAt([], 5, { cycle: 0, times: new Map() })).toBeNull();
  });
});

describe("a new shot with much room", () => {
  it("lasts ten seconds in a gap, and takes over all that is left of a long shot", () => {
    expect(roomAt([], 5, timing)).toEqual({ from: 5, to: 15 });
    expect(roomAt(onLine([shot("long", 18)], timing), 2, timing)).toEqual({ from: 2, to: 18 });
  });
});

describe("a shot split in two", () => {
  it("is two shots with a cut between them, together as long as it was", () => {
    const next = splitShot(shots, 9.5, "second", timing);
    expect(spots(next).slice(1, 3)).toEqual([["lift", 7.5, 9.5], ["second", 9.5, 11.5]]);
    expect(next[2]).toMatchObject({ title: "lift", step: "up", transition: "cut", move: "push" });
  });

  it("each half takes its part of the camera's way, when it is known", () => {
    const pose = (x: number) => ({ position: [x, 0, 0] as [number, number, number], target: [0, 0, 0] as [number, number, number] });
    const [first, second] = splitShot(shots, 9.5, "second", timing, [{ start: pose(1), end: pose(2) }, { start: pose(2), end: pose(3) }]).slice(1, 3);
    expect([dollyOf(first!)!.end, dollyOf(second!)!.start]).toEqual([pose(2), pose(2)]);
  });

  it("not within a second of either end, nor between shots", () => {
    expect([8, 11, 12.5].map((line) => splitAt(shots, line, timing))).toEqual([null, null, null]);
    expect(splitShot(shots, 8, "second", timing)).toEqual(shots);
  });
});

describe("a copy of a shot", () => {
  it("goes right after it, in the room there is, or into the second half of its own time", () => {
    const apart = placeShot(shots, "lift", { from: 7.5, to: 9 }, timing);
    expect(roomForCopy(apart, "lift", timing)).toEqual({ from: 9, to: 10.5 });
    expect(roomForCopy(shots, "lift", timing)).toEqual({ from: 9.5, to: 11.5 });
    expect(roomForCopy(shots, "end", timing)).toEqual({ from: 24, to: 29 });
    expect(roomForCopy(shots, "gone", timing)).toBeNull();
  });
});

describe("a tour", () => {
  it("is the same with its fields in another order or none in an empty one, and another with any change", () => {
    const { id, ...rest } = shots[1]!;
    const again = shots.map((one, at) => (at === 1 ? { ...rest, id, words: undefined, transition: "glide" as const } : one));
    expect(sameShots(shots, again)).toBe(true);
    expect(sameShots(shots, changeShot(shots, "lift", { move: "push" }, timing))).toBe(true);
    expect(sameShots(shots, changeShot(shots, "lift", { move: "orbit" }, timing))).toBe(false);
    expect(sameShots(shots, shots.slice(1))).toBe(false);
  });
});

describe("a change to a shot", () => {
  it("leaves every shot where it stands for what doesn't touch its time, and keeps no empty field", () => {
    expect(changeShot(shots, "lift", { title: "Up", words: " " }, timing)).toEqual([shots[0], { ...shots[1], title: "Up" }, shots[2], shots[3]]);
    expect(changeShot(shots, "gone", { title: "Up" }, timing)).toEqual(shots);
  });

  it("goes to another step in the loop it stands in, stays where it is with none, and moves no other", () => {
    expect(spots(changeShot(shots, "whole", { step: "push" }, timing)).slice(1, 3)).toEqual([["pusher", 13.5, 17.5, "covered"], ["whole", 13.5, 17.5]]);
    expect(changeShot(shots, "end", { step: "up" }, timing).find(({ id }) => id === "end")).toMatchObject({ step: "up", at: -0.5 });
    expect(changeShot(shots, "lift", { step: undefined }, timing)[1]).toMatchObject({ at: 7.5 });
  });

  it("goes into it another way with no shot moved, and a glide is left out, as it is the usual way", () => {
    const cut = changeShot(shots, "lift", { transition: "cut" }, timing);
    expect(cut).toEqual([{ ...shots[0], seconds: 7.5 }, { ...shots[1], transition: "cut" }, shots[2], shots[3]]);
    expect(changeShot(cut, "lift", { transition: "glide" }, timing)).toEqual(shots);
  });
});

describe("a change made while a draft without the step of a shot shows", () => {
  /** The draft has no step for the pusher, so the line leaves that out. */
  const draft = { cycle: 20, times: new Map([["up", { start: 8, end: 9 }]]) };
  const line = onLine(shots, draft);
  const pusherAfter = (next: readonly TourShot[], saved = timing) => withSteps(next, shots, line, saved).find(({ id }) => id === "pusher");
  const camera = { start: { position: [4000, 0, 0], target: [0, 0, 0] }, end: { position: [3000, 0, 0], target: [0, 0, 0] } } satisfies TourShot["camera"];

  it("keeps the step and the place of a shot it doesn't move", () => {
    expect(line[2]).toMatchObject({ id: "pusher", step: undefined });
    expect(pusherAfter(changeShot(line, "lift", { title: "Up" }, draft))).toEqual(shots[2]);
    expect(pusherAfter(changeShot(line, "pusher", { title: "Push" }, draft))).toEqual({ ...shots[2], title: "Push" });
  });

  it("leaves a shot as the change made it once that moves it, gives it a step or a camera, or the saved motion has no such step either", () => {
    expect(pusherAfter(placeShot(line, "pusher", { from: 14 }, draft))).toMatchObject({ step: undefined, at: 14 });
    expect(pusherAfter(changeShot(line, "pusher", { step: "up" }, draft))).toMatchObject({ step: "up" });
    expect(pusherAfter(changeShot(line, "pusher", { camera }, draft))).toEqual({ ...line[2], camera });
    expect(pusherAfter(changeShot(line, "lift", { title: "Up" }, draft), draft)).toBe(line[2]);
  });
});
