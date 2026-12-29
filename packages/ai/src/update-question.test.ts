import { type ChangeLine, MotionFile, type UpdateQuestion } from "@kinemate/schema";
import { describe, expect, it } from "vitest";
import { answerFrom, questionMessage } from "./update-question.ts";

const found = { evidence: "Drawn so.", sure: "high" };
const step = { by: "you", profile: "air" };
const motion = MotionFile.parse({
  format: 1,
  belts: [],
  groups: [
    { ...found, id: "pusher", name: "Pusher", kind: "slide", axis: [0, -1, 0], travel: 50, modelledAt: 0, parts: ["Cell/Pusher Unit:1/Rod 50:1"] },
    { ...found, id: "lift", name: "Lift", kind: "slide", axis: [0, 0, 1], travel: 100, modelledAt: 0, parts: ["Cell/Lift Unit:1/Plate:1"] },
  ],
  stations: [],
  steps: [
    { ...step, id: "s1", do: "move", group: "pusher", to: 50, start: { first: true }, time: 0.5, why: "Pushes." },
    { ...step, id: "s2", do: "move", group: "lift", to: 100, start: { after: "s1" }, time: 0.5, why: "Lifts." },
  ],
});
const travel: UpdateQuestion = {
  id: "travel:pusher",
  things: ["pusher"],
  asks: "travel",
  travel: 50,
  parts: [{ old: "Cell/Pusher Unit:1/Rod 50:1", new: "Cell/Pusher Unit:1/Rod 100:1", was: [12, 90, 12], is: [12, 140, 12] }],
  suggested: 50,
};
const change = (unit: string): ChangeLine => ({ kind: "moved", parts: 1, old: [`Cell/${unit}:1/Bracket:1`], new: [`Cell/${unit}:1/Bracket:1`], by: [0, 5, 0] });

describe("questionMessage", () => {
  const message = questionMessage({ question: travel, motion, changes: [change("Pusher Unit"), change("Lift Unit")], from: "rev01", to: "rev02" });

  it("tells of what the question is about, and leaves the rest of the machine to the tools", () => {
    expect(message).toContain('"id":"pusher"');
    expect(message).toContain('"id":"s1"');
    expect(message).toContain("Cell/Pusher Unit:1/Bracket:1");
    expect(message).not.toMatch(/Lift/);
  });

  it("says how to write the answer, and never the question's own id", () => {
    expect(message).toMatch(/Write `answer` as the travel as a bare number/);
    expect(message).not.toContain("travel:pusher");
  });

  it("lists all that moves for a new part, which may ride on any of it", () => {
    const joins: UpdateQuestion = { id: "joins:x", things: ["pusher"], asks: "joins", parts: ["Cell/Pusher Unit:1/Sensor:1"], suggested: "pusher" };
    expect(questionMessage({ question: joins, motion, changes: [], from: "rev01", to: "rev02" })).toContain("- lift: Lift");
  });
});

describe("answerFrom", () => {
  const joins = { asks: "joins" } as UpdateQuestion;
  const place = { asks: "place" } as UpdateQuestion;

  it.each([
    [travel, " 100 ", 100],
    [place, "Moved", "moved"],
    [place, "40", 40],
    [joins, "None", null],
    // An id is a word, also when it reads as a number.
    [joins, "12", "12"],
    [{ asks: "which" } as UpdateQuestion, '["A/B:1", null]', ["A/B:1", null]],
    [{ asks: "way" } as UpdateQuestion, "[0, 1, 0]", [0, 1, 0]],
    [travel, "about 100", "about 100"],
  ])("reads the words as the question's own kind of answer (%#)", (question, words, answer) => {
    expect(answerFrom(question, words)).toEqual(answer);
  });
});
