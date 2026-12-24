import { KinemateError, tryLoadSettings } from "@kinemate/workspace";
import { acceptedLocales, hasLocale, type Language, LANGUAGES, localeFor, SAME_AS_COMPUTER, setLocale } from "@kinemate/words";

/** The languages Settings offers. Drafts are for the people who make Kinemate: `pnpm dev`, and a helper started with KINEMATE_DRAFT_LANGUAGES=1. */
export function offeredLanguages(): readonly Language[] {
  const drafts = process.env.NODE_ENV === "development" || process.env.KINEMATE_DRAFT_LANGUAGES === "1";
  return LANGUAGES.filter(({ draft }) => drafts || !draft);
}

/**
 * Sets the language of the page that is asked for: the one picked in Settings, else the first one the
 * browser prefers. The proxy waits for it, so every part of the page is made in one language.
 */
export async function setLanguageOf(request: Request): Promise<void> {
  const settings = await tryLoadSettings();
  const choice = settings instanceof KinemateError ? SAME_AS_COMPUTER : settings.language;
  setLocale(localeFor(choice, acceptedLocales(request.headers.get("accept-language")), offeredLanguages()));
}

/**
 * Sets the language from the first question a window asks after Kinemate started again, before it asks
 * for a page. The tool box and the desktop app name no language, so their questions change nothing.
 */
export async function firstLanguage(request: Request): Promise<void> {
  if (!hasLocale() && request.headers.has("accept-language")) await setLanguageOf(request);
}
