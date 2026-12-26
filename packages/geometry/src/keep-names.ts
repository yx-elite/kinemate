import type { DrawnBox, PartsMatch } from "@kinemate/schema";
import type { Move } from "@kinemate/schema/moves";
import { boxAfter, boxOf, type Fate, holderOf, inPlaceOf, named, type PartIndex } from "./part-fates.ts";

/** Something said of parts by their paths, such as that they are hidden. A sub-assembly stands for every part in it, and where one path lies inside another the nearest to a part counts. */
export type Said<What> = ReadonlyMap<string, What>;

/** What the nearest of `said` to `path` says of it. */
function nearest<What>(said: Said<What>, path: string): What | undefined {
  for (let at: string | undefined = path; at !== undefined; at = holderOf(at)) if (said.has(at)) return said.get(at);
  return undefined;
}

/**
 * The fewest names for parts something is said of, `of`. Each of `paths` stays one name while no part in it is
 * `other`. One that holds others too is told by the pieces of it that are fine, and what no name tells
 * then, by its own.
 */
export function namesFor<What>(index: PartIndex, paths: Iterable<readonly [string, What]>, of: Said<What>, { other, inside = of }: { other: (part: string) => boolean; inside?: { get: (part: string) => What | undefined } }): Map<string, What> {
  const names = new Map<string, What>();
  const name = (path: string, what: What): void => {
    if (!index.under(path).some(other)) {
      if (!names.has(path)) names.set(path, what);
    } else for (const kid of index.kids(path)) if (index.under(kid).some((part) => inside.get(part) === what)) name(kid, what);
  };
  for (const [path, what] of paths) name(path, what);
  const untold = [...of].filter(([part, what]) => nearest(names, part) !== what);
  for (const [what, parts] of Map.groupBy(untold, ([, what]) => what)) for (const path of named(parts.map(([part]) => part), index)) names.set(path, what);
  // A name of something else can lie between.
  for (const [part, what] of untold) if (nearest(names, part) !== what) names.set(part, what);
  return names;
}

/** What lists of parts need to follow their parts to the newer revision. */
type Followed = {
  older: PartIndex;
  newer: PartIndex;
  fates: ReadonlyMap<string, Fate>;
  find: (old: string) => string | null;
  /** The parts only the newer revision has. */
  added: readonly string[];
  /** What could be either of a few, and nobody said which. */
  doubtful: PartsMatch["unsure"];
  /** Where the place an old part stood in went. */
  placeWent: (old: string) => Move;
};

/** Carries what is said of parts to the newer revision, with the new names. See `sayer`. */
export type Say = <What>(said: Said<What>, inDoubt?: What) => Map<string, What>;

/**
 * Makes the one function that carries lists of parts to the newer revision, whatever they say: hidden,
 * see-through, shown by a view or made of steel. Each part keeps what was said of it, also when its
 * sub-assembly was dissolved or it is in another one now, and nothing is said of a part it wasn't said of before.
 * What is gone leaves the list. A new part goes with the sub-assembly around it.
 *
 * `inDoubt` is what must never be lost, as that a part is hidden: it may be in no file a customer gets.
 * Then a new part gets it too when it stands where such a part stood that is gone, when all else in its
 * sub-assembly has it, and when it may be such a part and nobody said which.
 */
export function sayer(followed: Followed): Say {
  const { older, newer, fates, find, added } = followed;
  const isNew = new Set(added);
  return <What>(said: Said<What>, inDoubt?: What) => {
    const now = new Map<string, What>();
    /** The old parts `inDoubt` is said of that are gone, and those that may be any of a few. */
    const lost: string[] = [];
    const seen = new Set<string>();
    for (const old of [...said.keys()].flatMap(older.under)) {
      if (seen.has(old)) continue;
      seen.add(old);
      const [is, what] = [fates.get(old)!.now, nearest(said, old)!];
      if (is) now.set(is.path, what);
      else if (what === inDoubt) lost.push(old);
    }
    if (inDoubt !== undefined) for (const part of standingIn(followed, lost, (old) => nearest(said, old) === inDoubt, (part) => now.get(part) === inDoubt)) now.set(part, inDoubt);
    const paths = [...said].flatMap(([path, what]) => {
      const is = find(path);
      // A path with no solid shape in either list, such as a sketch, stays.
      return is !== null && (newer.under(is).length > 0 || older.under(path).length === 0) ? [[is, what] as const] : [];
    });
    const names = namesFor(newer, paths, now, { other: (part) => !now.has(part) && !isNew.has(part) });
    // In the order they were in: of two materials for copies of one part, the last one counts.
    const order = new Map([...new Set(said.values())].map((what, at) => [what, at]));
    return order.size > 1 ? new Map([...names].sort(([, a], [, b]) => order.get(a)! - order.get(b)!)) : names;
  };
}

/**
 * The parts of the newer revision that may be one of the old parts `lost`, or stand where they stood. `was`
 * and `is` say which old and new parts are like them. A new sub-assembly in the place of an old one counts whole.
 */
function standingIn({ older, newer, added, doubtful, placeWent }: Followed, lost: readonly string[], was: (old: string) => boolean, is: (part: string) => boolean): string[] {
  const either = doubtful.filter(({ old }) => old.flatMap(older.under).some(was)).flatMap((group) => group.new.flatMap(newer.under));
  const isNew = new Set(added);
  const [stood, came] = [wholesOf(lost, older), wholesOf(added, newer)];
  const places = [...stood].flatMap(([path, parts]) => {
    const went = placeWent(parts[0]!);
    const boxes = [...parts.map((part) => older.part.get(part)!.box), ...(older.part.has(path) ? [] : [boxOf(parts.map((part) => older.part.get(part)!))])];
    return boxes.map((box) => boxAfter(went, box));
  });
  const inOne = (box: DrawnBox) => places.some((place) => inPlaceOf(place, box));
  const instead = [...came].flatMap(([path, parts]) => {
    const holder = holderOf(path);
    const others = holder?.includes("/") ? newer.under(holder).filter((part) => !isNew.has(part)) : [];
    if ((others.length > 0 && others.every(is)) || inOne(boxOf(parts.map((part) => newer.part.get(part)!)))) return parts;
    return parts.filter((part) => inOne(newer.part.get(part)!.box));
  });
  return [...either, ...instead];
}

/** `parts` by the biggest sub-assembly that holds only some of them, or by their own path. */
function wholesOf(parts: readonly string[], index: PartIndex): Map<string, string[]> {
  const all = new Set(parts);
  const whole = (path: string): string => {
    const holder = holderOf(path);
    return holder?.includes("/") && index.under(holder).every((part) => all.has(part)) ? whole(holder) : path;
  };
  return Map.groupBy(parts, whole);
}
