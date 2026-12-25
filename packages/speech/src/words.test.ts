import { describe, expect, it } from "vitest";
import { applyHeardAs, hintWords, removeFillers } from "./words.ts";

describe("filler words", () => {
  it("are left out, with the commas and capital letter tidied", () => {
    expect(removeFillers("Um, find the cylinder, uh, that lifts the pallet.", "en")).toBe("Find the cylinder, that lifts the pallet.");
    expect(removeFillers("The belt erm runs hmm left.", "en")).toBe("The belt runs left.");
    expect(removeFillers("Uhh", "en")).toBe("");
  });

  it("are only whole words: words that hold them stay", () => {
    expect(removeFillers("The umbrella and the hum stay.", "en")).toBe("The umbrella and the hum stay.");
  });

  it("are not units: a length keeps its mm, and its um for micrometres", () => {
    expect(removeFillers("Move the lift 25 mm up, um, then hmm 3 mm down.", "en")).toBe("Move the lift 25 mm up, then 3 mm down.");
    expect(removeFillers("Is that in mm or inches?", "en")).toBe("Is that in mm or inches?");
    expect(removeFillers("Leave, uh, a gap of 50 um there.", "en")).toBe("Leave, a gap of 50 um there.");
  });

  it("are not English words that look like them: err, and a name in capitals such as an ER collet", () => {
    expect(removeFillers("Let's err on the slow side, er, with the ER collet.", "en")).toBe("Let's err on the slow side, with the ER collet.");
  });

  it.each([
    ["de", "Fahr den Lift, uh, um 20 Grad hoch, hmm dann soll er warten.", "Fahr den Lift, um 20 Grad hoch, dann soll er warten."],
    ["pt", "Mova um pallet, uhm, e depois mais um.", "Mova um pallet, e depois mais um."],
    ["da", "Uh, palletten er klar, mhm, og den er tung.", "Palletten er klar, og den er tung."],
    ["auto", "Uh, der Stopper hält er um 5 mm höher.", "Der Stopper hält er um 5 mm höher."],
  ])("in another language, or one that isn't known (%s), are only sounds that are a word in no language", (language, said, written) => {
    expect(removeFillers(said, language)).toBe(written);
  });
});

describe("heard as", () => {
  it("writes your word where the model wrote another, as whole words in any case", () => {
    const vocabulary = [{ word: "Vexlo", heard: "vex low" }, { word: "pneumatic" }];
    expect(applyHeardAs("The Vex Low valve, not vex lows.", vocabulary)).toBe("The Vexlo valve, not vex lows.");
  });

  it("writes your word just as you typed it, dollar signs too", () => {
    expect(applyHeardAs("Open the cash box.", [{ word: "Box$$ $& $1", heard: "cash box" }])).toBe("Open the Box$$ $& $1.");
  });

  it("leaves a longer Hindi word alone that starts with what the model heard", () => {
    expect(applyHeardAs("पान पानी", [{ word: "पंप", heard: "पान" }])).toBe("पंप पानी");
  });
});

describe("hint words", () => {
  it("put your words first, then the names, each once", () => {
    expect(hintWords([{ word: "Vexlo" }, { word: "infeed" }], ["Line 3", "Infeed", " "])).toEqual(["Vexlo", "Infeed", "Line 3"]);
  });
});
