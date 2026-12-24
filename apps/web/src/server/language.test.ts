import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { locale, setLocale } from "@kinemate/words";
import { saveSettings, settingsPath } from "@kinemate/workspace";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { offeredLanguages, setLanguageOf } from "./language";

let home: string;

beforeEach(async () => {
  home = await mkdtemp(path.join(os.tmpdir(), "km-language-"));
  vi.stubEnv("KINEMATE_HOME", home);
  vi.stubEnv("KINEMATE_DRAFT_LANGUAGES", "1");
});
afterEach(async () => {
  vi.unstubAllEnvs();
  setLocale("en");
  await rm(home, { recursive: true, force: true });
});

/** The locale of a page that a browser with these languages asks for. */
async function shownTo(languages: string) {
  await setLanguageOf(new Request("http://127.0.0.1:3000/", { headers: { "accept-language": languages } }));
  return locale();
}

describe("offeredLanguages", () => {
  it("leaves out languages that aren't finished, but not for the people who make Kinemate", () => {
    const ids = () => offeredLanguages().map(({ id }) => id);
    expect(ids()).toContain("zh-CN");
    vi.stubEnv("KINEMATE_DRAFT_LANGUAGES", undefined);
    expect(ids()).toEqual(["en"]);
    vi.stubEnv("NODE_ENV", "development");
    expect(ids()).toContain("zh-CN");
  });
});

describe("setLanguageOf", () => {
  it("follows the computer until a language is picked, and again when the choice is taken back", async () => {
    expect(await shownTo("zh-CN,en;q=0.8")).toBe("zh-CN");
    await saveSettings({ language: "en" });
    expect(await shownTo("zh-CN,en-GB;q=0.8")).toBe("en-GB");
    await saveSettings({ language: "auto" });
    expect(await shownTo("zh-CN,en;q=0.8")).toBe("zh-CN");
  });

  it("shows no unfinished language, not even one that was picked before", async () => {
    await saveSettings({ language: "zh-CN" });
    vi.stubEnv("KINEMATE_DRAFT_LANGUAGES", undefined);
    expect(await shownTo("zh-CN,en-US;q=0.8")).toBe("en-US");
  });

  it("follows the computer when the settings file is broken, so the page that says so can still be read", async () => {
    await writeFile(settingsPath(), "{ broken");
    expect(await shownTo("zh-CN")).toBe("zh-CN");
  });
});
