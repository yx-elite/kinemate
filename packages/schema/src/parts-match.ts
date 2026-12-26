import { z } from "zod";
import { Vector } from "./cache.ts";

// Which part of an older revision is which part of a newer one, and what changed: what `matchParts`
// in packages/geometry works out from two part lists. See "Matching two revisions" in docs/geometry.md.

/** A path of `parts.json`, or the start of one, which names a sub-assembly. */
const Path = z.string().min(1);

/** The same part or sub-assembly in both revisions, whatever became of its name. */
const Pair = z.object({
  old: Path,
  new: Path,
  /** Its own name changed, not only its copy number. */
  renamed: z.literal(true).optional(),
  /** Another sub-assembly holds it now, not only the same one with a new name. */
  regrouped: z.literal(true).optional(),
});

/** A part that is in both revisions. What isn't said didn't change. */
export const PartPair = Pair.extend({
  /**
   * How far it went, in mm, on top of the machine's own `shift`, and whether it looks turned. A part
   * turned on the spot went [0, 0, 0]. What the data can't tell, such as a round part turned about its
   * own centre line, isn't turned.
   */
  moved: z.object({ by: Vector, turned: z.boolean() }).optional(),
  /**
   * Its shape changed. `off` says how much, as a share: the one of its volume, area and moments that
   * changed most. A mirror image has the same ones, so its `off` can be 0.
   */
  reshaped: z.object({ off: z.number().nonnegative(), mirrored: z.boolean() }).optional(),
});
export type PartPair = z.infer<typeof PartPair>;

/** A sub-assembly that is in both revisions. What became of its parts is in their own pairs. */
export const AssemblyPair = Pair.extend({
  /** Only its place says it is the same one: its name and most of its shapes are others, such as another gripper on the same flange. */
  swapped: z.literal(true).optional(),
});
export type AssemblyPair = z.infer<typeof AssemblyPair>;

/** The parts, and the sub-assemblies, that only one of the two revisions has. */
const Only = z.object({ parts: z.array(Path), assemblies: z.array(Path) });

/**
 * What became of each part and sub-assembly from an older revision to a newer one. What is in no list
 * didn't change: it has its old name in the same sub-assembly, whatever that one is called now. So two
 * equal revisions give empty lists, and a new name for a big sub-assembly is one line. `newPaths` works
 * out where anything is now. The order of the parts in the files changes nothing here.
 */
export const PartsMatch = z.object({
  /** How far the whole machine went, in mm: where most of its parts went together. */
  shift: Vector,
  parts: z.array(PartPair),
  assemblies: z.array(AssemblyPair),
  removed: Only,
  added: Only,
  /** Groups of old and new things that fit each other equally well, and nothing says which is which. They are in no other list. */
  unsure: z.array(z.object({ old: z.array(Path).min(1), new: z.array(Path).min(1) })),
});
export type PartsMatch = z.infer<typeof PartsMatch>;

/**
 * Where to find an old path in the newer revision: gives its new path, or null for one that was removed
 * or that nobody can be sure of. A path the older part list doesn't have, such as a sketch with no
 * solid shape, is where the sub-assembly that held it is.
 */
export function newPaths(match: PartsMatch): (old: string) => string | null {
  const known = new Map<string, string | null>([...match.parts, ...match.assemblies].map((pair) => [pair.old, pair.new]));
  for (const path of [...match.removed.parts, ...match.removed.assemblies, ...match.unsure.flatMap((group) => group.old)]) known.set(path, null);
  const find = (old: string): string | null => {
    const found = known.get(old);
    if (found !== undefined) return found;
    const cut = old.lastIndexOf("/");
    if (cut < 0) return old;
    const holder = find(old.slice(0, cut));
    return holder && holder + old.slice(cut);
  };
  return find;
}
