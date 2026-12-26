import { type Said, say } from "@kinemate/words";

const MAX_LENGTH = 100;
/** The most characters in the name of a workspace or a module: about what fits on its folder, its tile and its tab without a cut. */
export const NAME_MAX = 40;
const FORBIDDEN = /[<>:"/\\|?*]/;
const CONTROL = /[\u0000-\u001f\u007f]/;
// Windows keeps these names for devices, with or without an extension, such as "con" or "aux.txt".
const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;

/**
 * Why a typed name can't be a folder name on every computer, or null when it is fine.
 * The name is trimmed first. The rules are Windows' rules, the strictest ones.
 */
export function nameProblem(typed: string): Said | null {
  const name = typed.trim();
  if (!name) return say("names.empty");
  if (name.length > MAX_LENGTH) return say("names.tooLong", { most: MAX_LENGTH });
  if (FORBIDDEN.test(name)) return say("names.characters");
  if (CONTROL.test(name)) return say("names.control");
  if (name.startsWith(".")) return say("names.startsWithDot");
  if (name.endsWith(".")) return say("names.endsWithDot");
  if (RESERVED.test(name)) return say("names.keptByWindows", { name });
  return null;
}

/** Like `nameProblem`, for a workspace, whose name also has to fit on its folder. A longer name from before stays until it is changed. */
export function workspaceNameProblem(typed: string): Said | null {
  return typed.trim().length > NAME_MAX ? say("names.tooLong", { most: NAME_MAX }) : nameProblem(typed);
}

/** `name` with `ending` after it, such as "Conveyor v003". A long name is cut, so the whole still fits a file's name, but never through an emoji, which counts as two. */
export const nameEnding = (name: string, ending: string) => `${name.trim().slice(0, MAX_LENGTH - ending.length - 1).replace(/[\uD800-\uDBFF]$/, "").trimEnd()} ${ending}`;

/**
 * A module's folder name: the typed name in lower case, with a dash between words.
 * "Pick & Place" becomes "pick-place". Upper and lower case give the same folder, so "Infeed" and
 * "infeed" are the same module on every computer, even where the disk tells them apart.
 * The marks on a letter are part of it, such as the vowel signs of Hindi.
 */
export function moduleIdFor(typed: string): string {
  return typed
    .trim()
    .normalize("NFC")
    .toLowerCase()
    .replace(/(?:[^\p{L}\p{Mn}\p{Mc}\p{N}]|\p{Variation_Selector})+/gu, "-")
    .replace(/^[-\p{M}]+|-+$/gu, "");
}

/** Like `workspaceNameProblem`, for a module. It also checks the folder name the module would get. */
export function moduleNameProblem(typed: string): Said | null {
  const problem = workspaceNameProblem(typed);
  if (problem) return problem;
  const id = moduleIdFor(typed);
  if (!id) return say("names.needsLetter");
  if (RESERVED.test(id)) return say("names.keptByWindows", { name: id });
  return null;
}
