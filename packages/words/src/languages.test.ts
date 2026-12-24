import { describe, expect, it } from "vitest";
import { acceptedLocales, LANGUAGES, localeFor, SAME_AS_COMPUTER, spokenLanguages, TEST_LANGUAGE } from "./languages.ts";

const finished = LANGUAGES.filter(({ id }) => id === "en");

describe("spokenLanguages", () => {
  it("leaves the drafts to the people who make Kinemate", () => {
    expect(spokenLanguages().some(({ draft }) => draft)).toBe(false);
    expect(spokenLanguages(true)).toEqual(LANGUAGES);
  });
});

describe("localeFor", () => {
  it.each([
    // What the computer prefers, best first, and the locale Kinemate shows.
    [["en-GB", "en"], "en-GB"],
    [["zh-CN", "en"], "zh-CN"],
    [["zh-Hans-SG"], "zh-Hans-SG"],
    [["zh"], "zh"],
    // Traditional Chinese is another writing: a reader of it gets the next language they know.
    [["zh-TW", "en-US"], "en-US"],
    [["de-DE", "zh-CN"], "zh-CN"],
    [["de-DE"], "en"],
    [[], "en"],
  ])("follows a computer that prefers %j with %s", (computer, shown) => {
    expect(localeFor(SAME_AS_COMPUTER, computer, LANGUAGES)).toBe(shown);
  });

  it("shows the language you picked, written the computer's own way when it knows it", () => {
    expect(localeFor("en", ["zh-CN", "en-GB"], LANGUAGES)).toBe("en-GB");
    expect(localeFor("zh-CN", ["en-US"], LANGUAGES)).toBe("zh-CN");
    expect(localeFor(TEST_LANGUAGE, ["en-US"], LANGUAGES)).toBe(TEST_LANGUAGE);
  });

  it("follows the computer when the language you picked isn't offered, such as a draft or one from a newer Kinemate", () => {
    expect(localeFor("zh-CN", ["en-GB"], finished)).toBe("en-GB");
    expect(localeFor("ja", ["zh-CN"], LANGUAGES)).toBe("zh-CN");
  });

  it("never follows a computer into a language that isn't offered, or into the test language", () => {
    expect(localeFor(SAME_AS_COMPUTER, ["zh-CN", "en-US"], finished)).toBe("en-US");
    expect(localeFor(SAME_AS_COMPUTER, ["zh-CN"], finished)).toBe("en");
    expect(localeFor(SAME_AS_COMPUTER, ["en-AU"], [...LANGUAGES].reverse())).toBe("en-AU");
    for (const offered of [LANGUAGES, finished]) expect(localeFor(SAME_AS_COMPUTER, [TEST_LANGUAGE, "en-US"], offered)).toBe("en-US");
  });
});

describe("acceptedLocales", () => {
  it.each([
    ["en-GB,en;q=0.9", ["en-GB", "en"]],
    ["de;q=0.8, zh-CN , en;q=0.9", ["zh-CN", "en", "de"]],
    ["en, de;q=0, *;q=0.5", ["en"]],
    ["zh-CN ; q=0.7,en ;q=0.8", ["en", "zh-CN"]],
    ["zh-CN;Q=0,en;q=0.8", ["en"]],
    ["not a locale, en", ["en"]],
    ["*", []],
    ["", []],
    [null, []],
  ])("reads %j", (header, locales) => {
    expect(acceptedLocales(header)).toEqual(locales);
  });
});
