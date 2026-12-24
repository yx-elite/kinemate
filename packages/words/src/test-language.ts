type Texts = { readonly [key: string]: string | Texts };

const ACCENTS: Record<string, string> = { a: "å", e: "é", i: "î", o: "ö", u: "ü", c: "ç", n: "ñ", s: "š", y: "ý", z: "ž", A: "Å", E: "É", I: "Î", O: "Ö", U: "Ü", C: "Ç", N: "Ñ", S: "Š", Y: "Ý", Z: "Ž" };
/** How much longer a text gets than its English. Other languages are often a third longer. */
const LONGER = 0.4;
/** A text with no more letters than this, such as "mm" or "OK", is as short in every language. */
const SHORT = 2;
const FILLER = "one two three four five six seven eight nine ten ";

/** A text in the test language: accents, longer (but for a unit), and in brackets, so one that is missed or cut off stands out. Its blanks stay as they are. */
export function testText(text: string): string {
  const pieces = text.split(/(\{\{[^}]+\}\})/);
  const accented = pieces.map((piece, index) => (index % 2 ? piece : piece.replace(/[a-z]/gi, (letter) => ACCENTS[letter] ?? letter))).join("");
  const words = pieces.filter((_, index) => index % 2 === 0).join("");
  if (words.replace(/[^a-z]/gi, "").length <= SHORT) return `[${accented}]`;
  const extra = Math.ceil(words.length * LONGER);
  return `[${accented} ${FILLER.repeat(Math.ceil(extra / FILLER.length)).slice(0, extra).trim()}]`;
}

/** Every text of a group in the test language. */
export function testTexts(texts: Texts): Texts {
  return Object.fromEntries(Object.entries(texts).map(([key, value]) => [key, typeof value === "string" ? testText(value) : testTexts(value)]));
}
