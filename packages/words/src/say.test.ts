import { afterEach, describe, expect, it } from "vitest";
import { setLocale } from "./locale.ts";
import { asIs, say } from "./say.ts";
import { inEnglish, told } from "./t.ts";

afterEach(() => setLocale("en"));

describe("a text that is written later", () => {
  it("is written in the language of the moment, and in English on demand", () => {
    const said = say("names.empty");
    setLocale("en-XA");
    expect(told(said)).not.toBe("Type a name.");
    expect(inEnglish(said)).toBe("Type a name.");
    setLocale("en");
    expect(told(said)).toBe("Type a name.");
  });

  it("holds other texts, keeps words from elsewhere and joins several texts", () => {
    const step = say("errors.notJson");
    expect(told(say("errors.invalidFile", { file: "motion.json", problem: step }))).toBe("motion.json: is not valid JSON");
    expect(told([asIs("Disk full."), say("errors.stopped")])).toBe("Disk full. Stopped.");
    // A Chinese full stop is as wide as a letter: no space after it.
    expect(told([asIs("磁盘已满。"), asIs("已停止。")])).toBe("磁盘已满。已停止。");
  });

  it("writes numbers for its reader, and as they are for Kinora and the logs", () => {
    const said = say("speech.download.stoppedShort", { done: 1200, size: 5000000 });
    setLocale("de-DE");
    expect(told(said)).toContain("1.200 of 5.000.000 bytes");
    expect(inEnglish(said)).toContain("1200 of 5000000 bytes");
  });

  it("picks the form of a count, and names the agent by itself", () => {
    const clash = (names: string, count: number) => told(say("ai.chat.undoClash", { names, count }));
    expect(clash("Lift", 1)).toBe("Nothing was undone: Lift changed after Kinora's change, and undoing it would lose that edit. Change it by hand instead.");
    expect(clash("Lift and Gripper", 2)).toContain("Change them by hand");
  });
});
