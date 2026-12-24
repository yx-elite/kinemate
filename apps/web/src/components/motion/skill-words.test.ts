import type { ChatListed, Skill } from "@kinemate/schema";
import { describe, expect, it } from "vitest";
import { repeatedAsk, skillName, skillsFor } from "./skill-words";

const NOW = Date.parse("2026-12-12T12:00:00Z");
const daysAgo = (days: number) => new Date(NOW - days * 24 * 60 * 60 * 1000).toISOString();
const chat = (hint: string, days: number, find = true): ChatListed => ({ id: `${hint}-${days}`, hint, find, startedAt: daysAgo(days) }) as ChatListed;
const skill = (name: string, hint: string): Skill => ({ name, hint, savedAt: daysAgo(30) });

describe("repeatedAsk", () => {
  it("offers a hint asked three times this week, however its marks and capitals were written", () => {
    const chats = [chat("The stoppers rise.", 0), chat("the stoppers RISE", 2), chat("Something else", 1), chat("The stoppers rise", 5)];
    expect(repeatedAsk(chats, [], [], NOW)).toEqual({ hint: "The stoppers rise.", times: 3 });
  });

  it("tells two Hindi hints apart that differ only in their vowel signs", () => {
    expect(repeatedAsk([chat("पानी", 0), chat("पाना", 1), chat("पानी", 2)], [], [], NOW)).toBeUndefined();
    expect(repeatedAsk([chat("पानी", 0), chat("पानी!", 1), chat("पानी", 2)], [], [], NOW)).toEqual({ hint: "पानी", times: 3 });
  });

  it("counts only this week, only chats that found what moves, and never an empty hint", () => {
    expect(repeatedAsk([chat("Belts", 0), chat("Belts", 1), chat("Belts", 9)], [], [], NOW)).toBeUndefined();
    expect(repeatedAsk([chat("Belts", 0), chat("Belts", 1), chat("Belts", 2, false)], [], [], NOW)).toBeUndefined();
    expect(repeatedAsk([chat("", 0), chat("", 1), chat("", 2)], [], [], NOW)).toBeUndefined();
  });

  it("leaves out a hint saved as a skill already, or put off with Not now", () => {
    const chats = [chat("Belts on top", 0), chat("Belts on top", 1), chat("Belts on top", 2)];
    expect(repeatedAsk(chats, [skill("belts-top", "Belts on top!")], [], NOW)).toBeUndefined();
    expect(repeatedAsk(chats, [], ["belts on top"], NOW)).toBeUndefined();
  });

  it("offers the newest of two repeated hints", () => {
    const chats = [chat("Old ask", 3), chat("Old ask", 4), chat("Old ask", 5), chat("New ask", 0), chat("New ask", 1), chat("New ask", 6)];
    expect(repeatedAsk(chats, [], [], NOW)?.hint).toBe("New ask");
  });
});

describe("skillName", () => {
  it("names a hint by its first three words that say something", () => {
    expect(skillName("The two belts run right to left on top.", [])).toBe("two-belts-run");
  });

  it("never takes a name that is taken, and always gives one", () => {
    expect(skillName("Stoppers rise", ["stoppers-rise"])).toBe("stoppers-rise-2");
    expect(skillName("Stoppers rise", ["stoppers-rise", "stoppers-rise-2"])).toBe("stoppers-rise-3");
    expect(skillName("The… of the", [])).toBe("my-hint");
    expect(skillName("Förderband läuft", [])).toBe("forderband-lauft");
  });
});

describe("skillsFor", () => {
  it("puts the names that start with what you typed first", () => {
    const skills = [skill("two-belts", "a"), skill("belts-on-top", "b"), skill("stoppers", "c")];
    expect(skillsFor("belts", skills).map((found) => found.name)).toEqual(["belts-on-top", "two-belts"]);
    expect(skillsFor("", skills)).toHaveLength(3);
  });
});
