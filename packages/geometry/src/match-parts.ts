import type { PartsMatch } from "@kinemate/schema";
import { changesOf } from "./part-pose.ts";
import { type Cost, join, type Pair, pairing, wayOf } from "./pair-up.ts";
import { isLeaf, isWrapper, type Leaf, type Node, type PartList, partTrees, type Point, sizeless } from "./part-tree.ts";

/** Two sub-assemblies that share more than this of their shapes can be one, and so can two things whose boxes share more than this of their length, width and height. */
const HALF = 0.5;
/** Boxes are taken this many mm bigger all round, so a thin plate that got a little thicker still lies in its old place. */
const MARGIN = 5;
/** Of two things, one more shape or word in common in a hundred counts more than any way between them, in mm. */
const SHAPES_FIRST = 1e8;

const AXES = [0, 1, 2] as const;
/** Two sub-assemblies that are one. `ways` is how far its parts can have gone: some of them together, or with what holds it. */
type Held = { old: Node; now: Node; ways: Point[] };

/**
 * Says which part and which sub-assembly of an older part list is which one of a newer one, and what
 * changed, by their shapes, their places and their names. The surest signs come first, so a weaker one
 * never takes what a surer one finds:
 *
 * 1. From the top of the tree down, what is where it was or moved together, and the sub-assemblies
 *    with the same name or most of the same shapes.
 * 2. The same again among everything left, for what is under another sub-assembly now.
 * 3. The sub-assemblies that only have another size in their name, or stand in the place of an old one.
 * 4. The parts that moved alone or have another name or shape, first inside their sub-assembly, then
 *    anywhere.
 *
 * `known` is what someone already said of what is in `unsure`: old paths, each with its new path, or null for
 * gone. It comes before every sign, so what is inside two of those sub-assemblies is paired too.
 *
 * The order of the parts in the files changes nothing. Throws when the two lists were made by different
 * recipes: a shape can have other numbers in each, so nearly every part would look like a new shape.
 */
export function matchParts(before: PartList, after: PartList, known: readonly (readonly [old: string, now: string | null])[] = []): PartsMatch {
  if (before.recipe !== after.recipe) throw new Error(`Part lists of recipe ${before.recipe} and recipe ${after.recipe} can't be matched. Process both revisions with the same Kinemate first.`);
  const [older, newer] = partTrees(before, after);
  const { pair, settle, unsure } = pairing();
  const held: Held[] = [];

  /** Goes into sub-assemblies that found their partner. `around` is how far what holds them can have gone. */
  const open = (olds: Node[], around: Point[]) => {
    for (const old of olds) {
      const now = old.partner!;
      const settled = settle(old.kids, now.kids, around);
      held.push({ old, now, ways: settled.ways });
      open(settled.found.filter((node) => !isLeaf(node)), settled.ways);
      matchAssemblies(assembliesIn(old), assembliesIn(now), settled.ways);
    }
  };
  /** `anywhere` is for sub-assemblies from all over the machine, where the same name alone says little. */
  const matchAssemblies = (olds: Node[], news: Node[], ways: Point[], anywhere = false) => {
    const apart = centresApart(ways);
    open(pair(olds, news, anywhere ? mostlyAlike(apart) : apart, { by: (node) => node.own, far: "always" }), ways);
    open(pair(olds, news, apart, { by: withContents((node) => node.label) }), ways);
    open(pair(olds, news, apart, { by: (node) => node.contents }), ways);
    open(pair(olds, news, mostlyAlike(apart), { far: "always" }), ways);
  };

  const shift = wayOf(older.leaves, newer.leaves, [[0, 0, 0]], { name: belowTop, times: 2 })?.way ?? [0, 0, 0];
  older.partner = newer;
  const [olds, news] = [older, newer].map((top) => new Map([...assembliesUnder(top), ...top.leaves].map((node) => [node.path, node]))) as [Map<string, Node>, Map<string, Node>];
  const said = known.flatMap(([path, is]) => {
    const [old, now] = [olds.get(path), is === null ? undefined : news.get(is)];
    if (old && now) join(old, now);
    else if (old) for (const node of isLeaf(old) ? [old] : [old, ...assembliesUnder(old), ...old.leaves]) node.gone = true;
    return old && now && !isLeaf(old) ? [old] : [];
  });
  open(said, [shift]);
  open([older], [shift]);
  const anywhere = settle(assembliesUnder(older), assembliesUnder(newer), [shift]);
  open(anywhere.found, anywhere.ways);
  matchAssemblies(assembliesUnder(older), assembliesUnder(newer), anywhere.ways, true);
  // `held` grows on the way: what is found inside a new pair is looked at too.
  for (const { old, now, ways } of held) {
    const [olds, news, boxes] = [assembliesIn(old), assembliesIn(now), boxesApart(ways)];
    open(pair(olds, news, boxes, { by: sizelessName, far: "always" }), ways);
    const swapped = pair(olds, news, boxes, { far: "always" });
    for (const node of swapped) node.swapped = true;
    open(swapped, ways);
  }
  const { ways } = settle(older.leaves, newer.leaves, [shift]);
  for (const { old, now, ways } of held) pairMoved(pair, partsIn(old), partsIn(now), ways);
  // A screw or a nut that went alone to another sub-assembly is another one: a machine has hundreds of each.
  pairMoved(pair, older.leaves.filter(({ shape }) => shape.fastener !== "sure"), newer.leaves, ways, true);
  return resultOf(older, newer, shift, unsure);
}

/** A part's path without the machine's own name, which often holds the revision. */
const belowTop = ({ path }: Node) => path.slice(path.indexOf("/") + 1);

/** Pairs the parts of one sub-assembly that aren't where they were, or with `anywhere`, those left all over the machine. */
function pairMoved(pair: Pair, olds: Leaf[], news: Leaf[], ways: Point[], anywhere = false): void {
  const apart = centresApart(ways);
  const boxes = boxesApart(ways);
  const sides = anywhere ? boxes : sidesApart(ways);
  // The same name and shape, first with the same copy number.
  pair(olds, news, apart, { by: withContents((node) => node.own), far: anywhere ? "alone" : "always" });
  pair(olds, news, apart, { by: withContents((node) => node.label) });
  // The same name with a new shape.
  pair(olds, news, sides, { by: (node) => node.own, far: "always" });
  pair(olds, news, sides, { by: (node) => node.label });
  // The same shape with a new name, first to the last digit, then a little different.
  pair(olds, news, apart, { by: (node) => `${(node as Leaf).equal}`, far: anywhere ? "never" : "alone" });
  pair(olds, news, apart, { by: (node) => node.contents, far: anywhere ? "never" : "alone" });
  // Another size in the name, then most of the same words in it, and at last another part in the same place.
  pair(olds, news, boxes, { by: sizelessName, far: "always" });
  if (anywhere) return;
  pair(olds, news, mostlyNamed(boxes), { far: "always" });
  pair(olds, news, boxes, { far: "always" });
}

const partsIn = (node: Node) => node.kids.filter(isLeaf);
const assembliesIn = (node: Node) => node.kids.filter((kid) => !isLeaf(kid));
const assembliesUnder = (node: Node): Node[] => assembliesIn(node).flatMap((kid) => [kid, ...assembliesUnder(kid)]);

const withContents = (name: (node: Node) => string) => (node: Node) => name(node) && `${name(node)}\n${node.contents}`;
const sizelessName = (node: Node) => sizeless(node.label);

// These three run for every old thing and every new one it could be, so they make no lists on the way.

/** How far apart two centres are, after the one of `ways` that brings them nearest. */
const centresApart = (ways: Point[]): Cost => ({ center: old }, { center: now }) => {
  let least = Infinity;
  for (const way of ways) least = Math.min(least, (now[0] - old[0] - way[0]) ** 2 + (now[1] - old[1] - way[1]) ** 2 + (now[2] - old[2] - way[2]) ** 2);
  return Math.sqrt(least);
};

/** The same for two boxes: how far the side that went furthest went. So it counts the place and the size at once. */
const sidesApart = (ways: Point[]): Cost => ({ box: old }, { box: now }) => {
  let least = Infinity;
  for (const way of ways) {
    let most = 0;
    for (const axis of AXES) most = Math.max(most, Math.abs(now[0][axis] - old[0][axis] - way[axis]), Math.abs(now[1][axis] - old[1][axis] - way[axis]));
    least = Math.min(least, most);
  }
  return least;
};

/** The same, only for two things in the same place and of about the same size: along each axis their boxes share more than half. */
const boxesApart = (ways: Point[]): Cost => {
  const apart = sidesApart(ways);
  const together = ({ box: old }: Node, { box: now }: Node, way: Point) => {
    for (const axis of AXES) {
      const [low, high] = [old[0][axis] + way[axis], old[1][axis] + way[axis]];
      const both = Math.min(high, now[1][axis]) - Math.max(low, now[0][axis]) + 2 * MARGIN;
      if (both <= HALF * (Math.max(high, now[1][axis]) - Math.min(low, now[0][axis]) + 2 * MARGIN)) return false;
    }
    return true;
  };
  return (old, now) => {
    for (const way of ways) if (together(old, now, way)) return apart(old, now);
    return Infinity;
  };
};

/** How much two sub-assemblies have in common: the share of the bigger one's parts that have a part of the same shape in the other. */
function shared(a: Node, b: Node): number {
  const [few, many] = a.counts.size < b.counts.size ? [a, b] : [b, a];
  const most = Math.max(few.counted, many.counted);
  if (Math.min(few.counted, many.counted) <= HALF * most) return 0;
  let both = 0;
  for (const [kind, count] of few.counts) both += Math.min(count, many.counts.get(kind) ?? 0);
  return both / most;
}

/** For two sub-assemblies with most of their shapes in common: the more, the better. */
const mostlyAlike = (apart: Cost): Cost => (old, now) => {
  const share = isWrapper(old) === isWrapper(now) ? shared(old, now) : 0;
  if (share <= HALF) return Infinity;
  // Someone put a sub-assembly round it, or took one away: then the one inside is it.
  if (assembliesIn(now).some((kid) => shared(old, kid) > share) || assembliesIn(old).some((kid) => shared(kid, now) > share)) return Infinity;
  return (1 - share) * SHAPES_FIRST + apart(old, now);
};

/** For two parts with most of the words of their names in common: the more, the better. So of two parts that lie in each other's place, a cover stays a cover. */
const mostlyNamed = (apart: Cost): Cost => (old, now) => {
  const cost = apart(old, now);
  if (cost === Infinity) return Infinity;
  const [a, b] = [wordsOf(old), wordsOf(now)];
  const share = a.intersection(b).size / (a.union(b).size || 1);
  return share > HALF ? (1 - share) * SHAPES_FIRST + cost : Infinity;
};
/** The words of a name without its sizes and numbers. */
const wordsOf = ({ label }: Node) => new Set(label.toLowerCase().match(/\p{L}{2,}/gu));

function resultOf(older: Node, newer: Node, shift: Point, unsure: PartsMatch["unsure"]): PartsMatch {
  /** Every one of `olds` that has a partner and isn't what a reader takes it for: the same name in the same sub-assembly. */
  const changed = <N extends Node, Change extends object>(olds: N[], changes: (old: N, now: N) => Change) =>
    olds.flatMap((old) => {
      const now = old.partner as N | undefined;
      if (!now) return [];
      const what = {
        // A number the program gave it isn't a name someone changed.
        ...((old.own || now.own) && old.label !== now.label && { renamed: true as const }),
        ...(old.holder!.partner !== now.holder && { regrouped: true as const }),
        ...changes(old, now),
      };
      const same = lastName(old) === lastName(now) && Object.keys(what).length === 0;
      return same ? [] : [{ old: old.path, new: now.path, ...what }];
    });
  const alone = (nodes: Node[]) => nodes.filter((node) => !node.partner && !node.unsure).map((node) => node.path);
  const only = (top: Node) => ({ parts: alone(top.leaves), assemblies: alone(assembliesUnder(top)) });
  return {
    shift,
    parts: changed(older.leaves, (old, now) => changesOf(old, now, shift)),
    assemblies: changed(assembliesUnder(older), (old) => (old.swapped ? { swapped: true as const } : {})),
    removed: only(older),
    added: only(newer),
    unsure,
  };
}

const lastName = ({ path }: Node) => path.slice(path.lastIndexOf("/") + 1);
