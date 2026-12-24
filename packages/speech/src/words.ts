import type { VoiceWord } from "@kinemate/schema";

/** Sounds people make while they think. Only these: "like" and "so" are real words too often. "mm" is a unit, and so are "um" and "hm" right after a number. */
const FILLERS = /(^|[\s,.;:!?])(?:(?<!\d\s)(?:u+m+|h+m+)|u+h+m*|e+r+m*|e+h+|m+h+m+|mmm+)(?=$|[\s,.;:!?])[,.]?/gi;

/**
 * Drops um, uh, erm and the like, for models that can't leave them out themselves, and tidies the
 * spaces and the capital letter they leave behind.
 */
export function removeFillers(text: string): string {
  const kept = text.replace(FILLERS, "$1").replace(/\s+([,.;:!?])/g, "$1").replace(/^[\s,.;:]+/, "").replace(/\s{2,}/g, " ").trim();
  // "Um, find the stopper" → "Find the stopper": the sentence lost its first word.
  return text.trimStart()[0] === text.trimStart()[0]?.toUpperCase() ? kept.charAt(0).toUpperCase() + kept.slice(1) : kept;
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Writes each word you listed where the model wrote what it heard instead, as whole words, any case. */
export function applyHeardAs(text: string, vocabulary: readonly VoiceWord[]): string {
  return vocabulary.reduce((now, { word, heard }) => (heard ? now.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escape(heard)}(?![\\p{L}\\p{N}])`, "giu"), () => word) : now), text);
}

/** The words to tell the model about: yours first, then the names, each once. */
export function hintWords(vocabulary: readonly VoiceWord[], names: readonly string[]): string[] {
  const words = [...vocabulary.map((entry) => entry.word), ...names].map((word) => word.trim()).filter(Boolean);
  return [...new Map(words.map((word) => [word.toLowerCase(), word])).values()];
}
