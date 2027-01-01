// What kind of window this is. The styles ask the same questions, in the same words.

/** One question to the browser. While the pages are built there is no window, and every answer is no. */
const asks = (query: string): MediaQueryList => (typeof window === "undefined" ? ({ matches: false } as MediaQueryList) : matchMedia(query));

/** Somebody asked for less motion. */
export const calm = asks("(prefers-reduced-motion: reduce)").matches;
/** A phone, or a window higher than it is wide. Its sections stand under one another, and nothing is pinned. */
export const NARROW = "(max-width: 760px), (max-aspect-ratio: 1/1)";
export const narrow = asks(NARROW);
/** As wide as a phone. */
export const phone = asks("(max-width: 760px)");
/** Whether the sections can be pinned while the page scrolls through them. */
export const canPin = () => !narrow.matches && !calm;
/** Somebody works with a mouse, or with something as exact. */
export const mouse = asks("(hover: hover) and (pointer: fine)");
/** Whether the page draws a scrollbar of its own: with a mouse, and not where somebody chose their own colours. */
export const OWN_BAR = "(hover: hover) and (pointer: fine) and (forced-colors: none)";
export const ownBar = asks(OWN_BAR);
/** So small that a machine with its buttons needs all of it. */
export const smallScreen = asks("(max-width: 760px), (max-height: 500px)");
/** Chromium, in any of its browsers. */
export const chromium = typeof navigator !== "undefined" && /Chrom(e|ium)/.test(navigator.userAgent);
