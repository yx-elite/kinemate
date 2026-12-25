import { createInstance, type FormatterModule, type TOptions } from "i18next";
import { AGENT } from "./agent.ts";
import { en } from "./en/index.ts";
import type { Key, ValuesFor } from "./keys.ts";
import { languageOf, SOURCE_LANGUAGE, spokenLanguages, TEST_LANGUAGE } from "./languages.ts";
import { locale } from "./locale.ts";
import { numberText } from "./numbers.ts";
import type { Said } from "./say.ts";
import { testTexts } from "./test-language.ts";
import zhCN from "./zh-CN.json" with { type: "json" };

/** Set for a text that no person reads in their own way: its numbers stay as the code has them. */
const PLAIN = "plainNumbers";

/** Stands beside what went into a blank of a Chinese text, until the text is whole. */
const EDGE = "\u2060";
/** No space stands between two Chinese letters: "张伟正在编辑", but "Alex 正在编辑". A name keeps the spaces it has itself. */
const whole = (text: string) => text.replace(/(?<=\p{Script=Han})(?:\u2060 \u2060?| \u2060)(?=\p{Script=Han})/gu, "").replaceAll(EDGE, "");

/** Writes the numbers in a text the way its reader does, a count too. */
const blanks: FormatterModule = {
  type: "formatter",
  init() {},
  add() {},
  addCached() {},
  format: (value: unknown, _format, language, options) => {
    const text = typeof value === "number" && !options?.[PLAIN] ? numberText(value, 3) : String(value);
    return language === "zh-CN" ? EDGE + text + EDGE : text;
  },
};

const i18n = createInstance();
void i18n.use(blanks).init({
  // The texts are all here, so everything is ready at once.
  initAsync: false,
  fallbackLng: SOURCE_LANGUAGE,
  resources: { [SOURCE_LANGUAGE]: { translation: en }, "zh-CN": { translation: zhCN } },
  // React makes every text safe itself.
  interpolation: { escapeValue: false, alwaysFormat: true, defaultVariables: { agent: AGENT } },
});

/** The app's language now, with its texts ready. */
function language(): string {
  const id = languageOf(locale())?.id ?? SOURCE_LANGUAGE;
  if (id === TEST_LANGUAGE && !i18n.hasResourceBundle(TEST_LANGUAGE, "translation")) i18n.addResourceBundle(TEST_LANGUAGE, "translation", testTexts(en));
  return id;
}

/**
 * The text of a key, in the language of the app: `t("settings.title")`, or `t("parts.found", { count: 3 })`.
 * Call it where the text is shown, inside a function. At the top of a file it would run once, and keep
 * the language the app started in.
 */
export function t<K extends Key>(key: K, ...[values]: ValuesFor<K>): string {
  return whole(i18n.t(key as string, { ...values, lng: language() } as TOptions));
}

/** Short facts in one line, such as "closer, cuts in". For names in a sentence, "a, b and c", take `listText`. */
export const factsText = (facts: Iterable<string>): string => [...facts].join(t("common.comma"));

/** Sentences one after the other, without the ones that aren't there. A Chinese one ends in a mark as wide as a letter, so no space stands after it. */
export const sentences = (said: readonly (string | false | undefined)[]): string => said.filter(Boolean).join(" ").replace(/(?<=[。！？]) /g, "");

function write(said: Said, options: { lng: string; [PLAIN]?: true }): string {
  if (said instanceof Array) return sentences(said.map((one) => write(one, options)));
  if ("asIs" in said) return said.asIs;
  const values = Object.entries(said.values ?? {}).map(([blank, value]) => [blank, typeof value === "object" ? write(value, options) : value]);
  return whole(i18n.t(said.key as string, { ...Object.fromEntries(values), ...options } as TOptions));
}

/** What was said, in the language of the app: for the person. */
export const told = (said: Said): string => write(said, { lng: language() });

/** What was said, in English, its numbers as the code has them: for Kinora, a log or a file that others read. */
export const inEnglish = (said: Said): string => write(said, { lng: SOURCE_LANGUAGE, [PLAIN]: true });

/** What was said, once in each language Kinemate speaks: for a page that can't know its reader's language. */
export const inEveryLanguage = (said: Said): { language: string; text: string }[] => spokenLanguages().map(({ id }) => ({ language: id, text: write(said, { lng: id }) }));
