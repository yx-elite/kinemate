import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { en } from "./en/index.ts";
import { LANGUAGES, SOURCE_LANGUAGE, TEST_LANGUAGE } from "./languages.ts";
import { flat, marksOf } from "./made-from.ts";
import { asksFor, FORM, keyOf, usedTexts } from "./used-texts.ts";

const here = fileURLToPath(new URL(".", import.meta.url));
const root = path.join(here, "..", "..", "..");

const blanksIn = (text: string) => [...new Set([...text.matchAll(/\{\{(.+?)\}\}/g)].map(([, name]) => name))].sort();
const others = (names: string[]) => names.filter((name) => name !== "count");

const english = new Map(flat(en));
const files = readdirSync(here).filter((file) => file.endsWith(".json"));

describe("the English texts", () => {
  it("are never empty, and a count has both its forms with the same blanks", () => {
    for (const [key, text] of english) {
      expect(text.trim(), key).not.toBe("");
      if (!FORM.test(key)) continue;
      const [one, other] = ["one", "other"].map((form) => english.get(`${keyOf(key)}_${form}`));
      expect([one, other], `both forms of ${keyOf(key)}`).not.toContain(undefined);
      expect(others(blanksIn(one!)), key).toEqual(others(blanksIn(other!)));
    }
  });

  it("are all used, so a text nobody reads is never translated", () => {
    const code = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "*.ts", "*.tsx", "*.mts", "*.cjs"], { cwd: root, encoding: "utf8" })
      .split("\n")
      .filter((file) => /^(apps|packages)\//.test(file) && !file.startsWith("packages/words/src/en/") && !file.includes(".test."))
      .map((file) => path.join(root, file))
      .filter((file) => existsSync(file))
      .map((file) => readFileSync(file, "utf8"))
      .join("\n");
    expect([...new Set([...english.keys()].map(keyOf))].filter((key) => !asksFor(code, key))).toEqual([]);
  });

  it("hold every text the desktop app asks for, which TypeScript doesn't read", () => {
    const desktop = path.join(root, "apps", "desktop");
    const read = (file: string) => readFileSync(path.join(desktop, file), "utf8");
    const code = readdirSync(desktop).filter((file) => file.endsWith(".cjs")).map(read).join("\n");
    const news = Object.values(JSON.parse(read("whats-new.json")) as Record<string, string[]>).flat();
    const asked = [...[...code.matchAll(/\bt\("(.+?)"/g)].map(([, key]) => key), ...news.map((line) => `desktop.news.${line}`)];
    const known = new Set([...english.keys()].map(keyOf));
    expect(asked.length).toBeGreaterThan(0);
    expect(asked.filter((key) => !known.has(key))).toEqual([]);
  });
});

describe("the texts a bundle keeps", () => {
  it("are also those of a key with its blank in the middle", () => {
    const texts = { checks: { plan: { name: "Plan", not: "Not checked" } }, steps: { plan: { name: "Plan" } } };
    expect(usedTexts(texts, "t(`checks.${check}.name`)")).toEqual({ checks: { plan: { name: "Plan" } } });
  });

  it("are those its code asks for, with both forms of a count", () => {
    const texts = { page: { play: "Play", pause: "Pause" }, side: { left: "Left", right: "Right" }, parts_one: "{{count}} part", parts_other: "{{count}} parts", away: { gone: "Gone" } };
    expect(usedTexts(texts, 't("page.play"),t("parts",{count:e}),t(`side.${e}`)')).toEqual({ page: { play: "Play" }, side: { left: "Left", right: "Right" }, parts_one: "{{count}} part", parts_other: "{{count}} parts" });
  });
});

describe("the translations", () => {
  it("are one file for each language Kinemate speaks", () => {
    const spoken = LANGUAGES.map(({ id }) => id).filter((id) => id !== SOURCE_LANGUAGE && id !== TEST_LANGUAGE);
    expect(files.sort()).toEqual(spoken.map((id) => `${id}.json`).sort());
  });

  it.each(files.filter((file) => LANGUAGES.some(({ id, draft }) => !draft && `${id}.json` === file)))("%s has every text, made from the English of today", (file) => {
    const read = (folder: string) => JSON.parse(readFileSync(path.join(here, folder, file), "utf8"));
    const written = new Set(flat(read(".")).map(([key]) => keyOf(key)));
    const marks = Object.entries(marksOf(en));
    expect(marks.filter(([key]) => !written.has(key)).map(([key]) => key), "not translated yet").toEqual([]);
    const from = read("../made-from");
    expect(marks.filter(([key, mark]) => from[key] !== mark).map(([key]) => key), "the English changed. Write these again, then run `pnpm --filter @kinemate/words translated`").toEqual([]);
  });

  it.each(files)("%s only has texts English has, none empty, each with the same blanks", (file) => {
    const forms = new Intl.PluralRules(file.replace(".json", "")).resolvedOptions().pluralCategories;
    for (const [key, text] of flat(JSON.parse(readFileSync(path.join(here, file), "utf8")))) {
      const form = FORM.exec(key)?.[1];
      const source = english.get(form ? `${keyOf(key)}_other` : key);
      expect(source, `${key} in English`).toBeDefined();
      expect(text.trim(), key).not.toBe("");
      if (form) expect(forms, `the forms of a count, for ${key}`).toContain(form);
      // Only a form of its own, such as "one part", may leave the number out.
      const compared = form && form !== "other" ? others : (names: string[]) => names;
      expect(compared(blanksIn(text)), key).toEqual(compared(blanksIn(source!)));
    }
  });
});
