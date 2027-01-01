import { LATER as COMPARE } from "../sections/compare/words.ts";
import { LATER as CORNER } from "../sections/corner/words.ts";
import { LATER as FILM } from "../sections/film/words.ts";
import { LATER as HERO } from "../sections/hero/words.ts";
import { LATER as MOTION } from "../sections/motion/words.ts";
import { LATER as SHARE } from "../sections/share/words.ts";
import { type In, inLanguage, type Language, type Words } from "../shared/language/language.ts";
import { LATER as TIMELINE } from "../shared/timeline/words.ts";

const LATER = { hero: HERO, corner: CORNER, film: FILM, motion: MOTION, compare: COMPARE, share: SHARE, timeline: TIMELINE } satisfies Words;
/** What the moving parts of the home page write later. They get it from the page, so a browser loads only one language. */
export const laterWords = (language: Language) => inLanguage(language, LATER);
export type LaterWords = In<typeof LATER>;
