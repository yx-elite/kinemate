import { moduleNameProblem } from "@kinemate/schema";
import { describe, expect, it } from "vitest";
import { freeName, nameFrom } from "./design-name";

describe("the name of a new design", () => {
  it.each([
    ["A lifting table for boxes of 20 kg, 400 x 300 x 250 mm. It lifts them.", "Lifting table for boxes"],
    ["Please design me a press for 2.5 mm pins", "Press for 2.5 mm pins"],
    ["swing arm", "Swing arm"],
    ["I want to make a conveyor", "Conveyor"],
    ["一个把箱子从输送带放到托盘上的机械手，每次一个", "一个把箱子从输送带放到托盘上的机"],
    ["???", "New design"],
    ["", "New design"],
    ["con", "New design"],
    ["Pick/place <unit>", "Pick place unit"],
    ["A".repeat(90), "A".repeat(16)],
  ])("is taken from its words: %s", (words, name) => {
    expect(nameFrom(words, "New design")).toBe(name);
    expect(moduleNameProblem(name)).toBeNull();
  });
  it("gets a number when the workspace has it", () => {
    expect(freeName("Lifting table", [])).toBe("Lifting table");
    expect(freeName("Lifting table", ["lifting table", "lifting-table 2"])).toBe("Lifting table 3");
    expect(freeName("B".repeat(40), ["b".repeat(40)])).toBe(`${"B".repeat(38)} 2`);
  });
});
