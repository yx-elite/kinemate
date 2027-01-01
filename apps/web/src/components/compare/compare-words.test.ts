import type { ChangeLine, MotionFile, UpdatePreview, UpdateQuestion } from "@kinemate/schema";
import { describe, expect, it } from "vitest";
import { answerText, becameText, type Before, changeFacts, itemAt, type Item, itemsOf, measureOf, nameCounts, questionFacts, titleOf } from "./compare-words";

/** A line with a pusher that slides 50 mm and a stop in a frame of its own. */
const motion = {
  belts: [],
  groups: [
    { id: "pusher", name: "Pusher", kind: "slide", axis: [1, 0, 0], travel: 50, parts: ["Line/Pusher (SUB):1/Rod 50:1"] },
    { id: "clamp", name: "Clamp", kind: "turn", axis: [0, 0, 1], travel: 90, parts: ["Line/Clamp:1"] },
  ],
} as unknown as MotionFile;
const before: Before = { motion, placed: { up: "z", front: "-y" } };
const change = (line: Partial<ChangeLine> & Pick<ChangeLine, "kind">): ChangeLine => ({ old: ["Line/Cabinet:1"], new: ["Line/Cabinet:1"], parts: 1, ...line });
const facts = (line: Parameters<typeof change>[0], on = before) => Object.fromEntries(changeFacts(change(line), on).map(({ name, was, is }) => [name, was === undefined ? is : `${was} → ${is}`]));
const itemOf = (line: ChangeLine): Item => ({ key: "a", at: 1, title: "", place: { old: line.old, new: line.new }, change: line, names: nameCounts(line) });
const measured = (line: Parameters<typeof change>[0]) => measureOf(itemOf(change(line)), before);

describe("changeFacts", () => {
  it("says how far a part went, which way and along which axis", () => {
    expect(facts({ kind: "moved", by: [300, 0, 0] })).toEqual({ Change: "Moved 300 mm right", "Along X, Y, Z": "+300, 0, 0 mm", Inside: "Line", Parts: "1", Motion: "No motion" });
    expect(facts({ kind: "moved", by: [0, 0, -20], turned: true }).Change).toBe("Moved 20 mm down and turned");
    // Nothing on the way is a zero with a minus.
    expect(facts({ kind: "moved", by: [-0.01, 0, 20] })["Along X, Y, Z"]).toBe("0, 0, +20 mm");
  });

  it("says it along the machine as it stands, also for a drawing with Y up", () => {
    const lying: Before = { motion, placed: { up: "y", front: "+z" } };
    expect(facts({ kind: "moved", by: [0, 20, 0] }, lying)).toMatchObject({ Change: "Moved 20 mm up", "Along X, Y, Z": "0, 0, +20 mm" });
  });

  it("names no direction for a slanted way", () => {
    expect(facts({ kind: "moved", by: [30, 40, 0] })).toMatchObject({ Change: "Moved 50 mm", "Along X, Y, Z": "+30, +40, 0 mm" });
  });

  it("calls the words that changed a size when they are numbers, and a name when they aren't", () => {
    expect(facts({ kind: "reshaped", old: ["Line/Tray L3750:1"], new: ["Line/Tray L4050:1"], grew: [300, 0, 0] })).toMatchObject({ Change: "300 mm longer", Size: "L3750 → L4050" });
    expect(facts({ kind: "renamed", old: ["Line/Guard:1"], new: ["Line/Fence:1"] })).toMatchObject({ Change: "New name", Name: "Guard → Fence" });
    expect(facts({ kind: "regrouped", old: ["Line/Frame:1/Leg:1"], new: ["Line/Stand:1/Leg:1"] })).toMatchObject({ Change: "Other assembly", Inside: "Frame → Stand" });
  });

  it("says that the motion carries over for what moves or holds what moves, and nothing for what is gone", () => {
    expect(facts({ kind: "moved", by: [0, 0, 20], old: ["Line/Pusher (SUB):1"], new: ["Line/Pusher (SUB):1"] }).Motion).toBe("Carries over");
    expect(facts({ kind: "removed", new: [] })).toEqual({ Change: "Removed", Inside: "Line", Parts: "1" });
  });

  it("leaves out how many parts there are when the list under it says so", () => {
    expect(facts({ kind: "moved", by: [0, 0, 20], old: ["Line/Stop:1", "Line/Pin:1"], new: ["Line/Stop:1", "Line/Pin:1"], parts: 2 })).not.toHaveProperty("Parts");
  });
});

describe("titleOf", () => {
  const under = (holder: string, names: string[]) => names.map((name) => `Line/${holder}:1/${name}:1`);

  it("says that many parts of a thing are not the thing itself", () => {
    expect(titleOf(under("Chute", ["Plate", "Cover", "Strut", "Tab", "Saddle", "Lid", "Hinge"]))).toBe("Parts of Chute");
    expect(titleOf(["Line/Chute:1"])).toBe("Chute");
  });

  it("counts the other names after the biggest one's, and leaves its screws out", () => {
    expect(titleOf(under("Chute", ["Arm Left", "Arm Right", "Rest", "Hex Nut M6"]))).toBe("Arm Left and 2 more");
    expect(titleOf(under("Chute", ["Hex Nut M6", "Arm Left", "Washer 6"]))).toBe("Arm Left");
  });
});

describe("a part with a new shape and a new name", () => {
  const line = change({ kind: "reshaped", old: ["Line/Chute Cover 87x225:1"], new: ["Line/Chute Stub Cover 84x115:1"], grew: [-110, 0, 0] });

  it("says the name it had", () => {
    expect(becameText(line, before)).toBe("New shape, was Chute Cover 87x225");
    expect(facts(line)).toMatchObject({ Change: "110 mm shorter", Name: "Chute Cover 87x225 → Chute Stub Cover 84x115" });
    // With only another size in its name, how much longer it got says more.
    expect(becameText({ ...line, old: ["Line/Tray L3750:1"], new: ["Line/Tray L4050:1"], grew: [300, 0, 0] }, before)).toBe("300 mm longer");
  });

  it("also says it in the list of the parts of one change", () => {
    const parts = { ...preview.parts, reshaped: [["Line/Strut 18x5:1", "Line/Arm 93x5:1"], ["Line/Strut 18x5:2", "Line/Arm 93x5:2"], ["Line/Rest:1", "Line/Rest:1"]] satisfies [string, string][] };
    const several = change({ kind: "reshaped", old: parts.reshaped.map(([old]) => old), new: parts.reshaped.map(([, now]) => now), parts: 3 });
    expect(itemsOf({ ...preview, changes: [several], parts }, before).changes[0]!.names).toEqual([{ name: "Arm 93x5", was: "Strut 18x5", count: 2 }, { name: "Rest", count: 1 }]);
  });
});

describe("nameCounts", () => {
  it("counts each name once, with the fasteners after what they hold", () => {
    const paths = ["Line/Hex Bolt M10x25 ISO 4017:1", "Line/Door:1", "Line/Hex Bolt M10x25 ISO 4017:2", "Line/Washer 10:1", "Line/Hinge:1"];
    expect(nameCounts(change({ kind: "added", old: [], new: paths, parts: 5 }))).toEqual([
      { name: "Door", count: 1 },
      { name: "Hinge", count: 1 },
      { name: "Hex Bolt M10x25 ISO 4017", count: 2 },
      { name: "Washer 10", count: 1 },
    ]);
  });
});

describe("measureOf", () => {
  it("shows how far a part went along one axis, and nothing for a slanted way or a part that is new", () => {
    expect(measured({ kind: "moved", by: [300, 0, 0] })).toMatchObject({ shows: "went" });
    expect(measured({ kind: "moved", by: [30, 40, 0] })).toBeNull();
    expect(measured({ kind: "added", old: [] })).toBeNull();
  });

  it("measures one of several things that are alike, and all of a unit with different parts", () => {
    const stops = ["Line/Stop:1", "Line/Stop:2"];
    // The newer file has other numbers, so the first of each list is not the same stop.
    const line: ChangeLine = { kind: "moved", by: [0, 0, 20], old: stops, new: ["Line/Stop:3", "Line/Stop:7"], parts: 2 };
    expect(measured({ ...line, pair: ["Line/Stop:1", "Line/Stop:7"] })).toMatchObject({ old: ["Line/Stop:1"], new: ["Line/Stop:7"] });
    expect(measured(line)).toBeNull();
    const unit = ["Line/Stop:1", "Line/Pin:1"];
    expect(measured({ kind: "moved", by: [0, 0, 20], old: unit, new: unit, parts: 2, pair: ["Line/Stop:1", "Line/Stop:1"] })).toMatchObject({ old: unit, new: unit });
  });

  it("writes the length the name gives when the model is about as long, and else what the model says", () => {
    const tray = measured({ kind: "reshaped", old: ["Line/Tray 200x60 L3750:1"], new: ["Line/Tray 200x60 L4050:1"], grew: [300, 0, 0] });
    if (tray?.shows !== "size") throw new Error("no size");
    expect([tray.is(4054.5), tray.was(3754.5)]).toEqual(["4,050 mm", "was 3,750 mm"]);
    expect(tray.is(4200)).toBe("4,200 mm");
  });
});

const travel: UpdateQuestion = {
  id: "travel:pusher",
  things: ["pusher"],
  asks: "travel",
  travel: 50,
  suggested: 50,
  parts: [
    { old: "Line/Pusher (SUB):1/Body 50:1", new: "Line/Pusher (SUB):1/Body 100:1", was: [120, 40, 40], is: [170, 40, 40] },
    { old: "Line/Pusher (SUB):1/Rod 50:1", new: "Line/Pusher (SUB):1/Rod 100:1", was: [150, 12, 12], is: [250, 12, 12] },
  ],
};
const preview: UpdatePreview = {
  from: "rev01",
  to: "rev02",
  questions: [travel],
  changes: [change({ kind: "moved", by: [300, 0, 0] }), change({ kind: "reshaped", old: travel.parts.map((part) => part.old), new: travel.parts.map((part) => part.new), parts: 2 })],
  counts: { same: 10, moved: 1, reshaped: 2, added: 0, removed: 0 },
  parts: { moved: [["Line/Cabinet:1", "Line/Cabinet:1"]], reshaped: travel.parts.map((part): [string, string] => [part.old, part.new]), added: [], removed: [] },
  went: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0],
  materials: { from: {}, to: {} },
  things: 2,
  carried: 1,
  draft: false,
};

describe("questions", () => {
  const { questions, changes } = itemsOf(preview, before);

  it("shows the old and the new size of each part, then how the motion goes now", () => {
    expect(questionFacts(travel, before)).toEqual([
      { name: "Body", was: "50", is: "100" },
      { name: "Rod", was: "50", is: "100" },
      { name: "Motion", is: "Slide, travel 50 mm" },
    ]);
  });

  it("measures the part whose size changed most", () => {
    expect(measureOf(questions[0]!, before)).toMatchObject({ shows: "size", old: ["Line/Pusher (SUB):1/Rod 50:1"], new: ["Line/Pusher (SUB):1/Rod 100:1"] });
  });

  it("draws how far a slide went, and nothing for a turn", () => {
    const place = (thing: string): UpdateQuestion => ({ id: `place:${thing}`, things: [thing], asks: "place", suggested: "same", places: [{ thing, travel: 50, from: 0, to: 30 }] });
    const about = (thing: string) => itemsOf({ ...preview, questions: [place(thing)] }, before).questions[0]!;
    expect(measureOf(about("pusher"), before)).toMatchObject({ shows: "went" });
    expect(measureOf(about("clamp"), before)).toBeNull();
  });

  it("opens the question of a part that has both a question and a change", () => {
    expect(itemAt([...questions, ...changes], "after", "Line/Pusher (SUB):1/Rod 100:1")).toBe(questions[0]);
    expect(itemAt([...questions, ...changes], "after", "Line/Cabinet:1/Door:1")).toBe(changes[0]);
    expect(itemAt([...questions, ...changes], "before", "Line/Frame:1")).toBeUndefined();
  });
});

it("names a way that is none of the choices", () => {
  const question = { id: "way:lift", asks: "way", things: ["lift"], from: [0, 0, 1], suggested: [0, 0, -1] } as UpdateQuestion;
  expect(answerText(question, [0, 0, -1], before)).toBe("Along −Z");
  expect(answerText(question, [0.6, 0.8, 0], before)).toContain("0.6, 0.8");
});

it("names the cycle a question about steps is for, once the machine has several", () => {
  const question: UpdateQuestion = { id: "reach:s2:pusher@c2", things: ["pusher"], asks: "reach", does: "takes", thing: "clamp", passes: [], steps: ["s2"], travel: 50, to: 10, off: [5, 0, 0], suggested: 15 };
  const names = (cycles?: Before["cycles"]) => questionFacts(question, { ...before, cycles }).map(({ name, is }) => `${name}: ${is}`);
  expect(names([{ id: "c1" }, { id: "c2", name: "Reject" }])[0]).toBe("Cycle: Reject");
  expect(names([{ id: "c2" }, { id: "c1", name: "Normal" }])[0]).toBe("Cycle: Cycle 1");
  expect(names([{ id: "c1" }])).toEqual(names());
});
