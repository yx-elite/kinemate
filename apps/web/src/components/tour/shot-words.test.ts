import type { ChangedShot, MotionFile, ShotEnds, TourShot } from "@kinemate/schema";
import { describe, expect, it } from "vitest";
import { numbersOf, rowText, shotRows, shotsAsk, wholeSays } from "./shot-words";

/** The lift goes up from 8 to 9 s, and the pusher pushes to 20 s. */
const motion = {
  format: 1,
  belts: [],
  stations: [],
  groups: [
    { id: "lift", name: "Lift", kind: "slide", parts: ["/m/table"], axis: [0, 0, 1], travel: 100, modelledAt: 0, why: "x", sure: "high" },
    { id: "box", name: "Carton", kind: "carried", parts: ["/m/box"], why: "x", sure: "high" },
  ],
  steps: [
    { id: "wait", do: "move", group: "lift", to: 0, start: { first: true }, time: 8, by: "you", profile: "air" },
    { id: "up", do: "move", group: "lift", to: 100, start: { after: "wait" }, time: 12, by: "you", profile: "air" },
  ],
} as unknown as MotionFile;

const shot: TourShot = { id: "lift", title: "Lift goes up", from: [1, 0, 0], move: "slide", seconds: 5, at: 8 };
/** A camera that looks at the middle from `start` and then `end` mm away. */
const ends = (start: number, end = start): ShotEnds => ({ start: { position: [start, 0, 0], target: [0, 0, 0] }, end: { position: [0, end, 0], target: [0, 0, 0] } });
const walk = (metres: number, eye = 1600) => ({ points: [{ at: [0, 0, 0] as [number, number, number] }, { at: [metres * 1000, 0, 0] as [number, number, number], looks: "box" }], eye });
const names = { numbers: numbersOf([{ ...shot, id: "whole" }, shot]), motion };
const shotsHeadline = (...of: Parameters<typeof shotsAsk>) => shotsAsk(...of).headline;
const said = (after: Partial<TourShot>, { before = {}, stood }: { before?: Partial<TourShot>; stood?: ShotEnds } = {}) => shotsHeadline([{ id: "lift", before: { ...shot, ...before }, after: { ...shot, ...before, ...after }, ...(stood && { stood }) }], names);

describe("a change of one shot, in words", () => {
  it.each<[string, string]>([
    [said({ camera: ends(1900) }, { stood: ends(3200) }), "Shot 2: closer, 3.2 to 1.9 m away"],
    [said({ camera: ends(3200) }, { before: { camera: ends(800) } }), "Shot 2: further away, 0.8 to 3.2 m away"],
    [said({ camera: ends(3200) }, { stood: ends(3200) }), "Shot 2: another view"],
    // Where the camera stood isn't known.
    [said({ camera: ends(1900) }), "Shot 2: another view"],
    [said({ move: "push" }), "Shot 2: push in, was slide"],
    [said({ seconds: 3 }), "Shot 2: shorter, 5 to 3 s"],
    [said({ at: 11 }), "Shot 2: later, 8 to 11 s"],
    [said({ cycle: 2 }), "Shot 2: in cycle 2, at 8 s"],
    [said({ step: "up", at: undefined }), "Shot 2: starts with Lift to 100 mm"],
    [said({ transition: "cut" }), "Shot 2: cuts in"],
    [said({ seeThrough: "auto" }), "Shot 2: looks through what is in the way"],
    [said({ seeThrough: undefined }, { before: { seeThrough: ["/m/guard"] } }), "Shot 2: looks through nothing"],
    [said({ title: "Up" }), "Shot 2: named “Up”"],
    [said({ words: "It goes up." }), "Shot 2: new description"],
    [said({ camera: { ...ends(3000), follow: "box" } }, { stood: ends(3000) }), "Shot 2: follows Carton"],
    // Its camera only went along with the carton.
    [said({ step: "up", at: undefined, camera: { ...ends(3000), follow: "box" } }, { before: { camera: { start: { position: [2000, 0, 0], target: [-1000, 0, 0] }, end: { position: [-1000, 3000, 0], target: [-1000, 0, 0] }, follow: "box" } } }), "Shot 2: starts with Lift to 100 mm"],
    [said({ camera: walk(4.6) }), "Shot 2: walks now, 4.6 m"],
    [said({ camera: walk(6.2, 1200) }, { before: { camera: walk(4.6) } }), "Shot 2: lower (1.6 to 1.2 m), another way (4.6 to 6.2 m)"],
    [said({ camera: ends(1900), seconds: 3, transition: "cut" }, { stood: ends(3200) }), "Shot 2: closer (3.2 to 1.9 m away), shorter (5 to 3 s), cuts in"],
    // No longer a walk.
    [said({ camera: ends(3200, 1900) }, { before: { camera: walk(4.6) } }), "Shot 2: another view"],
    // Numbers that lie close together don't read as the same.
    [said({ camera: walk(4.6, 1640) }, { before: { camera: walk(4.6) } }), "Shot 2: higher, 1.6 to 1.64 m"],
    [said({ camera: ends(1120) }, { stood: ends(1060) }), "Shot 2: further away, 1.06 to 1.12 m away"],
    [said({}), "Shot 2: set again, as it was"],
  ])("%s", (words, expected) => {
    expect(words).toBe(expected);
  });

  it("says what a new shot is, and that one is gone", () => {
    const added = (more: Partial<TourShot>): ChangedShot => ({ id: "k1", before: null, after: { ...shot, title: "Control panel", ...more } });
    expect(shotsAsk([added({})], names)).toEqual({ headline: "New shot: Control panel", facts: "5 s", rows: [] });
    expect(shotsAsk([added({ camera: walk(4.6), seconds: 10 })], names)).toEqual({ headline: "New walk: Control panel", facts: "4.6 m · 10 s · 1.6 m high", rows: [] });
    // In the chat it is one line.
    expect(shotRows([added({ camera: walk(4.6), seconds: 10 })], names).map(rowText)).toEqual(["New walk: Control panel, 4.6 m, 10 s, 1.6 m high"]);
    expect(shotsHeadline([{ id: "lift", before: shot, after: null }], names)).toBe("Shot 2: removed");
    // Once it is gone from the line it has no number any more.
    expect(shotsHeadline([{ id: "lift", before: shot, after: null }], { numbers: new Map(), motion: null })).toBe("“Lift goes up”: removed");
  });
});

describe("a change of several shots, in words", () => {
  const change = (id: string, after: Partial<TourShot>): ChangedShot => ({ id, before: { ...shot, id }, after: { ...shot, id, ...after } });

  it("says what they have in common, with their length together", () => {
    expect(shotsHeadline([change("whole", { seconds: 3 }), change("lift", { seconds: 3.5 })], names)).toBe("2 shots: shorter, 10 to 6.5 s");
    expect(shotsHeadline([change("whole", { transition: "cut" }), change("lift", { transition: "cut" })], names)).toBe("2 shots: cuts in");
    expect(shotsHeadline([change("whole", { seconds: 3 }), change("lift", { transition: "cut" })], names)).toBe("Changes to 2 shots");
  });

  it("counts how long the film stays on a shot, not what the shot says", () => {
    const row = (seconds: number, after: number) => shotsHeadline([{ ...change("lift", { seconds, transition: "cut" }), lasts: { before: 5, after } }], names);
    expect(row(3, 4)).toBe("Shot 2: shorter (5 to 4 s), cuts in");
    // Its end goes back by less than a second, so it stays on until the next one, as before.
    expect(row(4.5, 5)).toBe("Shot 2: cuts in");
  });

  it("says on each row only what the headline doesn't", () => {
    const rows = (...shots: ChangedShot[]) => shotsAsk(shots, names).rows.map(({ says, detail }) => says || detail);
    expect(rows(change("whole", { seconds: 3 }), change("lift", { seconds: 3.5 }))).toEqual(["5 to 3 s", "5 to 3.5 s"]);
    expect(rows(change("whole", { transition: "cut" }), change("lift", { transition: "cut" }))).toEqual([undefined, undefined]);
    expect(rows(change("whole", { seconds: 3 }), change("lift", { transition: "cut" }))).toEqual(["shorter, 5 to 3 s", "cuts in"]);
  });

  it("has a row for each", () => {
    expect(shotRows([change("whole", { seconds: 3 }), { id: "lift", before: shot, after: null }], names).map(rowText)).toEqual(["Shot 1: shorter, 5 to 3 s", "Shot 2: removed"]);
  });
});

describe("which parts a change hides or shows, in words", () => {
  const [guard, door, post] = ["/m/Guard:1", "/m/Guard:1/Door:1", "/m/Guard:1/Post:1"];
  it.each<[string, string]>([
    [wholeSays({ before: null, after: [guard] }, null), "Whole tour: hides Guard"],
    // The guard makes way for its other parts, which were hidden all along.
    [wholeSays({ before: [guard], after: [post], shown: [door] }, null), "Whole tour: shows Door again"],
    // The whole guard takes in the door that was hidden by itself.
    [wholeSays({ before: [door], after: [guard] }, null), "Whole tour: hides Guard"],
    [said({ hides: [guard] }, { before: { hides: [door] } }), "Shot 2: hides Guard"],
    [said({ shows: [door] }, { before: { hides: [guard] } }), "Shot 2: shows Door again"],
    [said({ hides: undefined, shows: undefined }, { before: { hides: [guard], shows: [door] } }), "Shot 2: shows Guard again"],
    [said({ shows: undefined }, { before: { shows: [door] } }), "Shot 2: hides Door"],
  ])("%s", (says, expected) => expect(says).toBe(expected));
});
