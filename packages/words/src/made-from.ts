import { createHash } from "node:crypto";
import { FORM, keyOf, type Texts } from "./used-texts.ts";

/** Every text by its whole key, such as "settings.title". */
export const flat = (texts: Texts, at = ""): [string, string][] => Object.entries(texts).flatMap(([key, value]) => (typeof value === "string" ? [[at + key, value]] : flat(value, `${at}${key}.`)));

/** A short mark of every English text, by its key. The marks saved when a language was written tell which English changed since. A count is one text. */
export const marksOf = (english: Texts): Record<string, string> => {
  const texts = new Map<string, string>();
  for (const [key, text] of flat(english)) texts.set(keyOf(key), (FORM.test(key) ? (texts.get(keyOf(key)) ?? "") : "") + text);
  return Object.fromEntries([...texts].map(([key, text]) => [key, createHash("sha256").update(text).digest("hex").slice(0, 8)]));
};
