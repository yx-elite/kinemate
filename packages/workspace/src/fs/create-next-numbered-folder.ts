import { readdir } from "node:fs/promises";
import path from "node:path";
import { tryCreateFolder } from "./create-new.ts";

/** Folder names such as "rev01": `prefix`, then a number at least `width` digits long. */
export type Numbering = { prefix: string; width: number };

/** The names in `names` that follow `numbering`, with their numbers, biggest first. */
export function numbered(names: string[], { prefix }: Numbering): { name: string; number: number }[] {
  return names
    .flatMap((name) => {
      const digits = name.startsWith(prefix) ? name.slice(prefix.length) : "";
      return /^\d+$/.test(digits) ? [{ name, number: Number(digits) }] : [];
    })
    .sort((a, b) => b.number - a.number);
}

/**
 * Makes the folder after the biggest one in `parent`, such as rev03 after rev02, and returns its
 * name. Making a folder is all or nothing, so two people asking at the same moment get different
 * numbers. rev99 is followed by rev100.
 */
export async function createNextNumberedFolder(parent: string, numbering: Numbering): Promise<string> {
  const [last] = numbered(await readdir(parent), numbering);
  for (let number = (last?.number ?? 0) + 1; ; number++) {
    const name = `${numbering.prefix}${String(number).padStart(numbering.width, "0")}`;
    if (await tryCreateFolder(path.join(parent, name))) return name;
  }
}
