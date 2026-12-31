import type { FastenerList, FastenerMarks, FastenerPart, PartsFile } from "@kinemate/schema";
import { readCache } from "./cache.ts";
import { PartNotFoundError } from "./errors.ts";
import { readLook } from "./look.ts";
import { NOTHING_CHOSEN, unlessNewer } from "./newer.ts";

/**
 * The fasteners of a part list, with the builder's answers in `marks`: every part that Kinemate
 * found, or that has an answer, once by its name, with the paths of all its copies. Shapes of one
 * name are one part: the surest finding counts for all of them.
 */
export function fastenerList(parts: PartsFile, marks: FastenerMarks = {}): FastenerList {
  const byName = new Map<string, FastenerPart>();
  for (const { path, shape } of parts.parts) {
    const { name, fastener } = parts.shapes[shape];
    let part = byName.get(name);
    if (!part) byName.set(name, (part = { name, found: null, marked: Object.hasOwn(marks, name) ? marks[name] : null, paths: [] }));
    if (fastener === "sure" || part.found === null) part.found = fastener;
    part.paths.push(path);
  }
  return { parts: [...byName.values()].filter((part) => part.found !== null || part.marked !== null) };
}

/** The fasteners of revision `revisionId`, or null until processing has made its part list. Anyone can read them. */
export async function readFasteners(root: string, moduleId: string, revisionId: string): Promise<FastenerList | null> {
  const [parts, look] = await Promise.all([readCache(root, moduleId, revisionId, "parts"), unlessNewer(readLook(root, moduleId), NOTHING_CHOSEN)]);
  return parts && fastenerList(parts, look.fasteners);
}

/** The name of the part at `path` in revision `revisionId`, which the builder's answer is kept by, and the part list. */
export async function fastenerNames(root: string, moduleId: string, revisionId: string, paths: readonly string[]): Promise<{ names: string[]; parts: PartsFile }> {
  const parts = await readCache(root, moduleId, revisionId, "parts");
  const byPath = new Map(parts?.parts.map((part) => [part.path, part] as const));
  const found = paths.flatMap((path) => byPath.get(path) ?? []);
  if (!parts || found.length < paths.length) throw new PartNotFoundError();
  return { names: found.map((part) => parts.shapes[part.shape].name), parts };
}

/** `marks` with `answers`, one after the other: true or false for the part named `name`, or null to take its answer back. */
export function withMarks(marks: FastenerMarks = {}, answers: readonly { name: string; fastener: boolean | null }[]): FastenerMarks | undefined {
  // Built from entries, so a name such as "__proto__" is kept as a name too.
  const next = new Map(Object.entries(marks));
  for (const { name, fastener } of answers) {
    next.delete(name);
    if (fastener !== null) next.set(name, fastener);
  }
  return next.size > 0 ? Object.fromEntries(next) : undefined;
}
