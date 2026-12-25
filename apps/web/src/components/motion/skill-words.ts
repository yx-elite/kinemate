import type { ChatListed, Skill } from "@kinemate/schema";

/** How often you ask the same thing in a week before Kinora offers to keep it as a skill. */
export const REPEATS = 3;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** A hint in a form that two ways of writing the same words share: small letters, no punctuation, single spaces. */
export const sameWords = (hint: string) =>
  hint
    .toLowerCase()
    .replace(/(?:[^\p{L}\p{Mn}\p{Mc}\p{N}]|\p{Variation_Selector})+/gu, " ")
    .trim();

/**
 * The hint you asked again and again this week, to offer as a skill: asked at least `REPEATS` times
 * in the chats on this computer, not saved as a skill yet, and not put off with **Not now**. The
 * newest such hint wins, in the words you wrote last.
 */
export function repeatedAsk(chats: readonly ChatListed[], skills: readonly Skill[], putOff: readonly string[], now: number): { hint: string; times: number } | undefined {
  const kept = new Set([...skills.map((skill) => sameWords(skill.hint)), ...putOff]);
  const asked = new Map<string, { hint: string; times: number; last: number }>();
  for (const chat of chats) {
    const at = Date.parse(chat.startedAt);
    const words = sameWords(chat.hint);
    if (!chat.find || !words || kept.has(words) || now - at > WEEK_MS) continue;
    const seen = asked.get(words);
    if (!seen) asked.set(words, { hint: chat.hint.trim(), times: 1, last: at });
    else asked.set(words, { hint: at > seen.last ? chat.hint.trim() : seen.hint, times: seen.times + 1, last: Math.max(at, seen.last) });
  }
  const found = [...asked.values()].filter((ask) => ask.times >= REPEATS).sort((a, b) => b.last - a.last)[0];
  return found && { hint: found.hint, times: found.times };
}

/** Little words a skill's name leaves out. */
const LITTLE = new Set("a an and the of on in at to is are it its this that these with for from by as be or how what which where".split(" "));

/** A short name for a hint, such as "two-belts-run" for "The two belts run…", not one of `taken`. */
export function skillName(hint: string, taken: readonly string[]): string {
  const words = sameWords(hint)
    .normalize("NFKD")
    .replace(/[^a-z0-9 ]/g, "")
    .split(" ")
    .filter((word) => word && !LITTLE.has(word));
  const base = words.slice(0, 3).join("-").slice(0, 36).replace(/-+$/, "") || "my-hint";
  let name = base;
  for (let count = 2; taken.includes(name); count++) name = `${base}-${count}`;
  return name;
}

/** The skills whose name has what you typed after /, the ones that start with it first. */
export function skillsFor(typed: string, skills: readonly Skill[]): Skill[] {
  const asked = typed.toLowerCase();
  const found = skills.filter((skill) => skill.name.includes(asked));
  return [...found.filter((skill) => skill.name.startsWith(asked)), ...found.filter((skill) => !skill.name.startsWith(asked))];
}
