import { describe, expect, it } from "vitest";
import { applyHeardAs, hintWords, removeFillers } from "./words.ts";

describe("filler words", () => {
  it("are left out, with the commas and capital letter tidied", () => {
    expect(removeFillers("Um, find the cylinder, uh, that lifts the pallet.")).toBe("Find the cylinder, that lifts the pallet.");
    expect(removeFillers("The belt erm runs hmm left.")).toBe("The belt runs left.");
    expect(removeFillers("Uhh")).toBe("");
  });

  it("are only whole words: words that hold them stay", () => {
    expect(removeFillers("The umbrella and the hum stay.")).toBe("The umbrella and the hum stay.");
  });
});

describe("heard as", () => {
  it("writes your word where the model wrote another, as whole words in any case", () => {
    const vocabulary = [{ word: "Festo", heard: "fest oh" }, { word: "pneumatic" }];
    expect(applyHeardAs("The Fest Oh valve, not fest ohs.", vocabulary)).toBe("The Festo valve, not fest ohs.");
  });
});

describe("hint words", () => {
  it("put your words first, then the names, each once", () => {
    expect(hintWords([{ word: "Festo" }, { word: "infeed" }], ["Line 3", "Infeed", " "])).toEqual(["Festo", "Infeed", "Line 3"]);
  });
});
