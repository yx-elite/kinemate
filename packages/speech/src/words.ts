import type { VoiceWord } from "@kinemate/schema";

/** Sounds people make while they think that are a word in no language the speech models write. "mm" is a unit. */
const SOUNDS = String.raw`u+h+m*|h+mm+|m+h+m+|mmm+`;
/**
 * More of them, in English only: "um", "er" and "eh" are everyday words in German, Portuguese, Danish
 * and others. Right after a number, "um" and "hm" are units, and "err" is a verb. "like" and "so" are
 * not here: they are real words too often.
 */
const ENGLISH_SOUNDS = String.raw`(?<!\d\s)(?:u+m+|hm)|(?!err\b)e+r+m*|e+h+`;
const wholeWords = (sounds: string) => new RegExp(String.raw`(^|[\s,.;:!?])(${sounds})(?=$|[\s,.;:!?])[,.]?`, "gi");
const ANYWHERE = wholeWords(SOUNDS);
const IN_ENGLISH = wholeWords(`${SOUNDS}|${ENGLISH_SOUNDS}`);

/**
 * Drops uh, hmm and the like, for models that can't leave them out themselves, and tidies the spaces
 * and the capital letter they leave behind. `language` is a code such as "en"; in any other language,
 * or when it isn't known ("auto"), um and er stay, because they may be words.
 */
export function removeFillers(text: string, language: string): string {
  const fillers = /^en\b/i.test(language) ? IN_ENGLISH : ANYWHERE;
  // All in capitals it is a name, such as an ER collet.
  const kept = text
    .replace(fillers, (found: string, before: string, sound: string) => (sound === sound.toUpperCase() ? found : before))
    .replace(/\s+([,.;:!?])/g, "$1")
    .replace(/^[\s,.;:]+/, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  // "Um, find the stopper" → "Find the stopper": the sentence lost its first word.
  return text.trimStart()[0] === text.trimStart()[0]?.toUpperCase() ? kept.charAt(0).toUpperCase() + kept.slice(1) : kept;
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Writes each word you listed where the model wrote what it heard instead, as whole words, any case. */
export function applyHeardAs(text: string, vocabulary: readonly VoiceWord[]): string {
  return vocabulary.reduce((now, { word, heard }) => (heard ? now.replace(new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])${escape(heard)}(?![\\p{L}\\p{M}\\p{N}])`, "giu"), () => word) : now), text);
}

/** The words to tell the model about: yours first, then the names, each once. */
export function hintWords(vocabulary: readonly VoiceWord[], names: readonly string[]): string[] {
  const words = [...vocabulary.map((entry) => entry.word), ...names].map((word) => word.trim()).filter(Boolean);
  return [...new Map(words.map((word) => [word.toLowerCase(), word])).values()];
}
