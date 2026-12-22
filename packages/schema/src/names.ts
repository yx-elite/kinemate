const MAX_LENGTH = 100;
const FORBIDDEN = /[<>:"/\\|?*]/;
const CONTROL = /[\u0000-\u001f\u007f]/;
// Windows keeps these names for devices, with or without an extension, such as "con" or "aux.txt".
const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;

/**
 * Why a typed name can't be a folder name on every computer, or null when it is fine.
 * The name is trimmed first. The rules are Windows' rules, the strictest ones.
 */
export function nameProblem(typed: string): string | null {
  const name = typed.trim();
  if (!name) return "Type a name.";
  if (name.length > MAX_LENGTH) return `A name can have at most ${MAX_LENGTH} characters.`;
  if (FORBIDDEN.test(name)) return 'A name can\'t use these characters: < > : " / \\ | ? *';
  if (CONTROL.test(name)) return "A name can't use control characters.";
  if (name.startsWith(".")) return "A name can't start with a dot.";
  if (name.endsWith(".")) return "A name can't end with a dot. Windows doesn't allow it.";
  if (RESERVED.test(name)) return `Windows keeps the name "${name}" for itself. Choose another name.`;
  return null;
}

/** `name` with `ending` after it, such as "Conveyor v003". A long name is cut, so the whole still fits a file's name, but never through an emoji, which counts as two. */
export const nameEnding = (name: string, ending: string) => `${name.trim().slice(0, MAX_LENGTH - ending.length - 1).replace(/[\uD800-\uDBFF]$/, "").trimEnd()} ${ending}`;

/**
 * A module's folder name: the typed name in lower case, with a dash between words.
 * "Pick & Place" becomes "pick-place". Upper and lower case give the same folder, so "Infeed" and
 * "infeed" are the same module on every computer, even where the disk tells them apart.
 */
export function moduleIdFor(typed: string): string {
  return typed
    .trim()
    .normalize("NFC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");
}

/** Like `nameProblem`, and also checks the folder name the module would get. */
export function moduleNameProblem(typed: string): string | null {
  const problem = nameProblem(typed);
  if (problem) return problem;
  const id = moduleIdFor(typed);
  if (!id) return "A module name needs at least one letter or number.";
  if (RESERVED.test(id)) return `Windows keeps the name "${id}" for itself. Choose another name.`;
  return null;
}
