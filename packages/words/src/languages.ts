/** The language every text is written in first. A text a translation lacks shows in it. */
export const SOURCE_LANGUAGE = "en";
/** English with accents and longer words, for finding texts that were missed or don't fit. */
export const TEST_LANGUAGE = "en-XA";
/** Follow the computer: the choice until a person picks a language. */
export const SAME_AS_COMPUTER = "auto";

export type Language = { id: string; name: string; draft?: true };

/** The languages Kinemate speaks, each by its own name. A draft isn't finished: only a helper that offers drafts shows it. */
export const LANGUAGES: readonly Language[] = [
  { id: SOURCE_LANGUAGE, name: "English" },
  { id: "zh-CN", name: "简体中文", draft: true },
  { id: TEST_LANGUAGE, name: "[Tëšt låñgüågé]", draft: true },
];

/** The languages a person can read Kinemate in. The drafts are only for the people who make it. */
export const spokenLanguages = (drafts = false): readonly Language[] => LANGUAGES.filter(({ draft }) => drafts || !draft);

/** The language and the script of a locale, such as "zh-Hans" for "zh-CN" and "zh-SG", but "zh-Hant" for "zh-TW". */
function writing(locale: string): string | undefined {
  try {
    const { language, script } = new Intl.Locale(locale).maximize();
    return `${language}-${script}`;
  } catch {
    return undefined;
  }
}

/** The language of `among` that a locale is read in, such as "en" for "en-GB". */
export function languageOf(locale: string, among: readonly Language[] = LANGUAGES): Language | undefined {
  return among.find(({ id }) => id === locale) ?? among.find(({ id }) => id !== TEST_LANGUAGE && writing(id) === writing(locale));
}

/**
 * The locale to show Kinemate in: its language, and how it writes numbers and dates. `choice` is the
 * language picked in Settings and `computer` the locales this computer prefers, best first. A language
 * takes the computer's own way to write it, such as "en-GB". One that isn't offered counts as not picked.
 */
export function localeFor(choice: string, computer: readonly string[], offered: readonly Language[]): string {
  const picked = offered.find(({ id }) => id === choice);
  // The test language is only ever picked by hand.
  const preferred = computer.filter((locale) => locale !== TEST_LANGUAGE);
  if (picked) return preferred.find((locale) => languageOf(locale, offered) === picked) ?? picked.id;
  return preferred.find((locale) => languageOf(locale, offered)) ?? SOURCE_LANGUAGE;
}

/** The locales of an Accept-Language header, best first: "de;q=0.8,en-GB" gives "en-GB", then "de". */
export function acceptedLocales(header: string | null): string[] {
  return (header ?? "")
    .split(",")
    .map((part) => {
      const [locale = "", ...rest] = part.split(";").map((piece) => piece.trim());
      const weight = rest.find((piece) => /^q=/i.test(piece));
      return { locale, weight: weight ? Number(weight.slice(2)) : 1 };
    })
    .filter(({ locale, weight }) => locale !== "*" && weight > 0 && writing(locale) !== undefined)
    .sort((a, b) => b.weight - a.weight)
    .map(({ locale }) => locale);
}
