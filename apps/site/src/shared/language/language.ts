// The languages of the site. Every text has all of them, side by side, in the `words.ts` of its section: a text that lacks one fails the type check.
// The first stands at the root of the site, and each other one under its own name, such as `/zh/`.

export const LANGUAGES = ["en", "zh"] as const;
export type Language = (typeof LANGUAGES)[number];
/** A text in each. An address of the site is one too. */
export type Text = Record<Language, string>;

/** How each calls itself, and in short, and its name for browsers and for shared links. */
export const ABOUT = {
  en: { name: "English", short: "EN", tag: "en", share: "en_US" },
  zh: { name: "简体中文", short: "中文", tag: "zh-CN", share: "zh_CN" },
} as const satisfies Record<Language, object>;
/** A page of the site: its language, and its address in English. */
export type Place = { language: Language; path: string };

/** The address of a page in one language, from its English one, such as `/library/`. */
export const pathIn = (language: Language, path: string) => (language === LANGUAGES[0] ? "" : `/${language}`) + path;
/** The same for a link, which each language gets its own of. */
export const inSite = (path: string) => Object.fromEntries(LANGUAGES.map((one) => [one, pathIn(one, path)])) as Text;

/** A tree of texts, and of whatever is the same in all languages. */
export type Words = string | number | boolean | undefined | Text | readonly Words[] | ({ readonly [name: string]: Words } & { readonly [One in Language]?: never });
/** The same tree with each text in one language. */
export type In<Tree> = Tree extends Text ? string : { [Name in keyof Tree]: In<Tree[Name]> };

const isText = (one: object): one is Text => LANGUAGES.every((language) => language in one);
function oneOf(language: Language, words: Words): unknown {
  if (typeof words !== "object") return words;
  if (Array.isArray(words)) return words.map((one: Words) => oneOf(language, one));
  if (isText(words)) return words[language];
  return Object.fromEntries(Object.entries(words).map(([name, one]) => [name, oneOf(language, one)]));
}
export const inLanguage = <const Tree extends Words>(language: Language, words: Tree) => oneOf(language, words) as In<Tree>;

/** Writes values into the blanks of a text: `filled("{many} parts", { many: 3 })`. */
export const filled = (text: string, blanks: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (_, name: string) => String(blanks[name]));
