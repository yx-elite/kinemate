import { createInstance, type FormatterModule, type TOptions } from "i18next";
import { en } from "./en/index.ts";
import type { Key, ValuesFor } from "./keys.ts";
import { languageOf, SOURCE_LANGUAGE, TEST_LANGUAGE } from "./languages.ts";
import { locale } from "./locale.ts";
import { numberText } from "./numbers.ts";
import { testTexts } from "./test-language.ts";
import zhCN from "./zh-CN.json" with { type: "json" };

/** Writes the numbers in a text the way its reader does, a count too. */
const blanks: FormatterModule = {
  type: "formatter",
  init() {},
  add() {},
  addCached() {},
  format: (value: unknown) => (typeof value === "number" ? numberText(value, 3) : String(value)),
};

const i18n = createInstance();
void i18n.use(blanks).init({
  // The texts are all here, so everything is ready at once.
  initAsync: false,
  fallbackLng: SOURCE_LANGUAGE,
  resources: { [SOURCE_LANGUAGE]: { translation: en }, "zh-CN": { translation: zhCN } },
  // React makes every text safe itself.
  interpolation: { escapeValue: false, alwaysFormat: true },
});

/**
 * The text of a key, in the language of the app: `t("settings.title")`, or `t("parts.found", { count: 3 })`.
 * Call it where the text is shown, inside a function. At the top of a file it would run once, and keep
 * the language the app started in.
 */
export function t<K extends Key>(key: K, ...[values]: ValuesFor<K>): string {
  const language = languageOf(locale())?.id ?? SOURCE_LANGUAGE;
  if (language === TEST_LANGUAGE && !i18n.hasResourceBundle(TEST_LANGUAGE, "translation")) i18n.addResourceBundle(TEST_LANGUAGE, "translation", testTexts(en));
  return i18n.t(key as string, { ...values, lng: language } as TOptions);
}
