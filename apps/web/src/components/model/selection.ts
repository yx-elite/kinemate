import { above, isUnder } from "@kinemate/schema";
import type { TreeRow } from "./tree-rows";

/**
 * What is selected: the paths of parts and sub-assemblies, in the order you chose them, and the one the parts
 * tree goes to (`lead`), or null when the tree stays where it is, such as after you took one out.
 */
export type Selection = { paths: readonly string[]; lead: string | null };

export const NOTHING: Selection = { paths: [], lead: null };

/** `paths` without those inside another one of them: a sub-assembly stands for every part in it, so each part counts once. */
export function outermost(paths: readonly string[]): readonly string[] {
  if (paths.length < 2) return paths;
  const all = new Set(paths);
  return [...all].filter((path) => !above(path).some((parent) => all.has(parent)));
}

/** Shift and a click on the part at `path` in 3D: adds it, or takes out what carries its mark, which may be a sub-assembly it is in. */
export function withPick(paths: readonly string[], path: string): Selection {
  if (!isUnder(new Set(paths), path)) return { paths: [...paths, path], lead: path };
  const holding = new Set([path, ...above(path)]);
  return { paths: paths.filter((one) => !holding.has(one)), lead: null };
}

/** ⌘ or Ctrl and a click on a row: adds what the row stands for, or takes it out when all of it is selected. */
export function withRow(paths: readonly string[], row: Pick<TreeRow, "path" | "paths">): Selection {
  const own = new Set(row.paths);
  const others = paths.filter((path) => !own.has(path));
  if (paths.length - others.length === own.size) return { paths: others, lead: null };
  return { paths: [...others, ...row.paths], lead: row.path };
}

/**
 * Shift and a click on a row: what every row from number `from` to number `to` stands for, either way round. A row
 * of copies or fasteners that is open stands for nothing itself: the rows under it do.
 */
export const rowRange = (rows: readonly Pick<TreeRow, "path" | "paths" | "open">[], from: number, to: number): string[] =>
  rows.slice(Math.min(from, to), Math.max(from, to) + 1).flatMap((row) => (row.path === null && row.open ? [] : row.paths));

/** Whether all a row stands for is selected, also with a sub-assembly it is in: then its menu is that of the whole selection. */
export function holdsRow(paths: readonly string[], row: Pick<TreeRow, "paths">): boolean {
  const all = new Set(paths);
  return row.paths.every((path) => isUnder(all, path));
}

/** Whether two lists name the same paths, in any order. */
export const samePaths = (a: readonly string[], b: readonly string[]) => a.length === b.length && new Set([...a, ...b]).size === new Set(a).size;
