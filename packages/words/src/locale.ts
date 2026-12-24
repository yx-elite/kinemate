import { SOURCE_LANGUAGE } from "./languages.ts";

const LOCALE = Symbol.for("kinemate.locale");
/** Next.js loads this file more than once in the helper, so the locale lives on globalThis. */
const held = globalThis as { [LOCALE]?: string; document?: { documentElement: { lang: string } } };

/**
 * The locale every text, number and date is shown in, such as "en-GB". In a window it is the one the page
 * was sent in. The helper has one for all, because it works for one person: the proxy sets it before
 * each page.
 */
export function locale(): string {
  return held[LOCALE] ?? (held.document?.documentElement.lang || SOURCE_LANGUAGE);
}

/** Whether the locale is known. In the helper it isn't until a window asks for something. */
export const hasLocale = () => held[LOCALE] !== undefined;

export function setLocale(next: string): void {
  held[LOCALE] = next;
}
