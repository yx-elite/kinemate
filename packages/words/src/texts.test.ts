import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { en } from "./en/index.ts";
import { LANGUAGES, SOURCE_LANGUAGE, TEST_LANGUAGE } from "./languages.ts";

type Texts = { readonly [key: string]: string | Texts };

const here = fileURLToPath(new URL(".", import.meta.url));
const FORM = /_(zero|one|two|few|many|other)$/;

/** Every text by its whole key, such as "settings.title". */
const flat = (texts: Texts, at = ""): [string, string][] => Object.entries(texts).flatMap(([key, value]) => (typeof value === "string" ? [[at + key, value]] : flat(value, `${at}${key}.`)));
/** The key `t` takes: the forms of a count, `parts_one` and `parts_other`, are one key. */
const keyOf = (key: string) => key.replace(FORM, "");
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
    const root = path.join(here, "..", "..", "..");
    const code = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "*.ts", "*.tsx", "*.mts"], { cwd: root, encoding: "utf8" })
      .split("\n")
      .filter((file) => /^(apps|packages)\//.test(file) && !file.startsWith("packages/words/src/en/") && !file.includes(".test."))
      .map((file) => path.join(root, file))
      .filter((file) => existsSync(file))
      .map((file) => readFileSync(file, "utf8"))
      .join("\n");
    // By its whole key, or as one of a group that the code picks from: t(`speech.quality.${quality}`).
    const used = (key: string) => code.includes(`"${key}"`) || code.includes(`\`${key.slice(0, key.lastIndexOf(".") + 1)}\${`);
    expect([...new Set([...english.keys()].map(keyOf))].filter((key) => !used(key))).toEqual([]);
  });
});

describe("the translations", () => {
  it("are one file for each language Kinemate speaks", () => {
    const spoken = LANGUAGES.map(({ id }) => id).filter((id) => id !== SOURCE_LANGUAGE && id !== TEST_LANGUAGE);
    expect(files.sort()).toEqual(spoken.map((id) => `${id}.json`).sort());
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
