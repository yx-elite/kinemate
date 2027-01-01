// What a visitor chose, in their own browser and nowhere else. There is nothing in it until they choose, and a browser may refuse to keep anything: then
// the page does without.

/** The names it is kept under: the language, that the line which offers another one was closed, and the look. */
export const KEPT = { language: "kinemate-language", line: "kinemate-language-line", look: "kinemate-look" };

/** What is kept under this name. The first scripts of a page use it too, so it may use nothing from outside itself. */
export function kept(name: string) {
  try {
    return localStorage.getItem(name);
  } catch {
    return null;
  }
}
export function quietly<T>(go: () => T) {
  try {
    return go();
  } catch {
    return undefined;
  }
}
export const keep = (name: string, value: string) => quietly(() => localStorage.setItem(name, value));
