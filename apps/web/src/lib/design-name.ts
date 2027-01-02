import { moduleIdFor, moduleNameProblem, NAME_MAX } from "@kinemate/schema";

/** How many words a name gets at most, and how many signs of a language that puts no space between its words. */
const WORDS = 5;
const SIGNS = 16;
/** What an order begins with, and no name does: "Please design a ...". Only of English, and another language's words stay as they are. */
const BEFORE = /^(?:please|i|we|want|need|would|like|to|can|could|you|design|make|build|create|draw|me|us|my|our|a|an|the)\s+/i;
/** What no name ends with. */
const AFTER = /\s+(?:for|of|with|that|which|and|or|to|a|an|the|in|into|on|by|from|at|it|is|as|\d+)$/i;

/** A short name for a new design from its first words, such as "Lifting table for boxes". `usual` is what it is called when they say nothing one can use. */
export function nameFrom(words: string, usual: string): string {
  const [first = ""] = words.split(/[\n;:!?()，。；：！？、（）]|[.,](?!\d)/).map((one) => one.trim()).filter(Boolean);
  let name = first.replace(/[<>"/\\|*\u0000-\u001f\u007f]+/g, " ").trim();
  while (BEFORE.test(name)) name = name.replace(BEFORE, "");
  const some = name.split(/\s+/).slice(0, WORDS);
  while (some.length > 1 && some.join(" ").length > NAME_MAX) some.pop();
  name = some.join(" ");
  if (name.length > SIGNS && !name.includes(" ")) name = [...name].slice(0, SIGNS).join("");
  while (AFTER.test(name)) name = name.replace(AFTER, "");
  name = name.charAt(0).toLocaleUpperCase() + name.slice(1);
  return !name || moduleNameProblem(name) ? usual : name;
}

/** The name, or the first with a number that no module of the workspace has yet. Two names that give one folder are the same. */
export function freeName(name: string, taken: readonly string[]): string {
  const folders = new Set(taken.map(moduleIdFor));
  for (let n = 1; ; n++) {
    const ending = n > 1 ? ` ${n}` : "";
    const one = name.slice(0, NAME_MAX - ending.length).trimEnd() + ending;
    if (!folders.has(moduleIdFor(one))) return one;
  }
}
