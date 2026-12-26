import type { PartsMatch } from "@kinemate/schema";
import { length, minus, tidy } from "./part-pose.ts";
import { isLeaf, type Node, type Point } from "./part-tree.ts";

/** Two places within this many mm are the same place. */
const NEAR = 1;
/** One of several copies that went further than this many mm can't be told from the others. */
const REACH = 400;
/** How many of the best an old thing remembers. */
const OPTIONS = 32;
/** The side of the cells places are looked up by, in mm. */
const CELL = 8;

/** How badly two things fit, in mm. Infinity when they can't be the same. */
export type Cost = (old: Node, now: Node) => number;
export type Pair = <N extends Node>(olds: N[], news: N[], apart: Cost, rule?: { by?: (node: Node) => string; far?: "always" | "alone" | "never" }) => N[];

const isFree = (node: Node) => !node.partner && !node.unsure && !node.gone;
/** Two copies of one thing: nobody can tell them apart, so it never matters which one is taken. */
const areCopies = (a: Node, b: Node) => a.label === b.label && a.contents === b.contents;
const areEqual = (a: Node, b: Node) => isLeaf(a) && isLeaf(b) && a.equal === b.equal;
export const join = (old: Node, now: Node) => {
  old.partner = now;
  now.partner = old;
};

/** How many different ways things can have moved together in one sub-assembly. More than one edit makes, and it keeps a machine where all is new quick. */
const MOST_WAYS = 20;

/** The two ways to find partners, and what stays unsure. Both only look at what has no partner yet, and give the old ones that got one in `found`. */
export function pairing() {
  const unsure: PartsMatch["unsure"] = [];

  /**
   * Pairs what has the same contents and is where it was, or went the same way as others. `around` is
   * how far what holds them can have gone. The way that puts the most in place goes first: in a row of
   * rollers that moved by one roller, all but one would seem to have stayed. Gives every way there was.
   */
  const settle = <N extends Node>(olds: N[], news: N[], around: Point[]): { found: N[]; ways: Point[] } => {
    const found: N[] = [];
    const ways: Point[] = [];
    while (ways.length < MOST_WAYS) {
      const best = wayOf(olds.filter(isFree), news.filter(isFree), around, { name: (node) => node.own });
      if (!best) break;
      found.push(...inPlace(olds, news, best.way));
      ways.push(best.way);
    }
    return { found, ways: [...ways, ...around.filter((way) => !ways.includes(way))] };
  };

  /**
   * Pairs what has the same contents and stands `way` from where it was. Of two in one place, it takes
   * the one with the same name, then the one with the same measures to the last digit. When nothing
   * tells them apart, they are unsure.
   */
  const inPlace = <N extends Node>(olds: N[], news: N[], way: Point): N[] => {
    const at = placesOf(news.filter(isFree));
    const found: N[] = [];
    for (const same of [(a: Node, b: Node) => a.own === b.own && a.label === b.label, areCopies]) {
      for (const old of olds.filter(isFree)) {
        const now = at(old, way).find((node) => isFree(node) && same(old, node));
        if (!now) continue;
        join(old, now);
        found.push(old);
      }
    }
    const left = olds.filter(isFree);
    const before = placesOf(left);
    const back = minus([0, 0, 0], way);
    for (const surely of [areEqual, () => true]) {
      for (const old of left) {
        const now = isFree(old) ? at(old, way).find((node) => isFree(node) && surely(old, node)) : undefined;
        if (!now) continue;
        const news = at(old, way).filter((node) => isFree(node) && surely(old, node) && !areCopies(node, now));
        const olds = before(now, back).filter((node) => isFree(node) && surely(node, now) && !areCopies(node, old));
        if (news.length + olds.length > 0) {
          leave([old, ...olds], [now, ...news]);
          continue;
        }
        join(old, now);
        found.push(old);
      }
    }
    return found;
  };

  /** Notes that nobody can say which of `olds` is which of `news`. */
  const leave = (olds: Node[], news: Node[]) => {
    for (const node of [...olds, ...news]) node.unsure = true;
    unsure.push({ old: olds.map((node) => node.path).sort(), new: news.map((node) => node.path).sort() });
  };

  /**
   * Pairs each old thing with the new one that fits it best, the best of all first. `apart` says how
   * badly two fit, in mm. Only two with the same `by` can be one, and never when that is empty. `far`
   * says when two can be further apart than `REACH`: "alone" is when both are the last of their kind.
   */
  const pair: Pair = (olds, news, apart, { by = () => "all", far = "alone" } = {}) => {
    const groups = Map.groupBy(news.filter(isFree), by);
    return [...Map.groupBy(olds.filter(isFree), by)].flatMap(([key, from]) => {
      const to = key ? groups.get(key) : undefined;
      if (!to) return [];
      const reach = far === "always" || (far === "alone" && from.length === 1 && to.length === 1) ? Number.MAX_VALUE : REACH;
      return pairGroup(from, to, (old, now) => {
        const cost = apart(old, now);
        return cost <= reach ? cost : Infinity;
      });
    });
  };

  const pairGroup = <N extends Node>(from: N[], to: N[], cost: Cost): N[] => {
    const options = optionsOf(to, cost);
    // The best try is last. Of equal ones, the first path is.
    const tries = from.toReversed().flatMap((old) => options(old)[0] ?? []).sort((a, b) => b.cost - a.cost);
    const found: N[] = [];
    while (tries.length) {
      const { old, now, cost: least } = tries.pop()!;
      if (!isFree(old)) continue;
      if (!isFree(now)) {
        // Another one took it, so its next best goes back where it belongs among the tries.
        const next = options(old)[0];
        if (next) tries.splice(firstBelow(tries, next.cost), 0, next);
        continue;
      }
      const others = tries.slice(firstBelow(tries, least + 2 * NEAR)).map((other) => other.old).filter(isFree);
      const rivals = rivalsOf({ old, now, cost: least }, others, to, options, cost);
      if (rivals.olds.length + rivals.news.length === 0) {
        join(old, now);
        found.push(old);
        continue;
      }
      leave([old, ...rivals.olds], [now, ...rivals.news]);
    }
    return found;
  };

  return { pair, settle, unsure };
}

/** An old thing, a new one it could be, and how badly they fit. */
type Try<N> = { old: N; now: N; cost: number };

/** Gives the few best new things an old one could be, the best first, of those that are still free. It remembers them, so thousands of copies don't each look at every other one again and again. */
function optionsOf<N extends Node>(to: N[], cost: Cost): (old: N) => Try<N>[] {
  const known = new Map<N, Try<N>[]>();
  return (old) => {
    const left = known.get(old)?.filter(({ now }) => isFree(now));
    if (left?.length) return left;
    const best: Try<N>[] = [];
    for (const now of to) {
      if (!isFree(now)) continue;
      const tried = cost(old, now);
      if (tried === Infinity || (best.length === OPTIONS && tried >= best[OPTIONS - 1]!.cost)) continue;
      const place = best.findIndex((other) => tried < other.cost);
      best.splice(place < 0 ? best.length : place, 0, { old, now, cost: tried });
      if (best.length > OPTIONS) best.pop();
    }
    known.set(old, best);
    return best;
  };
}

/**
 * What makes the best try a guess: other new things that `old` fits as well, and other old things that
 * fit `now` as well. A copy of the same thing is no rival, and neither is one that fits something else
 * as well that this try leaves to it. `others` are the old things with a try nearly as good, and `to` all
 * the new ones.
 */
function rivalsOf<N extends Node>({ old, now, cost: least }: Try<N>, others: N[], to: N[], options: (old: N) => Try<N>[], cost: Cost): { olds: N[]; news: N[] } {
  const asGood = (one: Node, other: Node) => cost(one, other) < least + NEAR;
  const known = options(old);
  // With more that fit as well than it remembers, all of them are looked at.
  const all = known.length === OPTIONS && known.at(-1)!.cost < least + NEAR ? to.filter(isFree) : known.map((option) => option.now);
  const news = all
    .filter((other) => other !== now && !areCopies(other, now) && asGood(old, other))
    .filter((other) => !others.some((one) => cost(one, other) < cost(old, other) + NEAR && !asGood(one, now)));
  const olds = others
    .filter((one) => !areCopies(one, old) && asGood(one, now))
    .filter((one) => !options(one).some((option) => option.now !== now && option.cost < cost(one, now) + NEAR && !asGood(old, option.now)));
  return { olds, news };
}

/** Where a try with this `cost` goes in `tries`, which stand from the worst to the best. */
function firstBelow(tries: { cost: number }[], cost: number): number {
  let [low, high] = [0, tries.length];
  while (low < high) {
    const middle = (low + high) >> 1;
    if (tries[middle]!.cost > cost) low = middle + 1;
    else high = middle;
  }
  return low;
}

/**
 * The way that puts the most of `olds` on something in `news` with the same contents: one of `around`,
 * or one that two or more went together, if it puts more than `times` as many in place. Undefined when
 * there is none. Which ways to try, those that are the only one of their kind say, or the only one of
 * their kind with their `name`.
 */
export function wayOf(olds: Node[], news: Node[], around: Point[], { name, times = 1 }: { name: (node: Node) => string; times?: number }): { way: Point; count: number } | undefined {
  const votes = [(node: Node) => name(node) && `${name(node)}\n${node.contents}`, (node: Node) => node.contents].flatMap((by) => {
    const [from, to] = [onlyOnes(olds, by), onlyOnes(news, by)];
    return [...from].flatMap(([key, old]) => (to.has(key) ? [minus(to.get(key)!.center, old.center)] : []));
  });
  const common = [...Map.groupBy(votes, (way) => way.map(Math.round).join(" ")).values()].sort((a, b) => b.length - a.length).slice(0, 3);
  const at = placesOf(news);
  const countOf = (way: Point) => ({ way, count: olds.filter((old) => at(old, way).length > 0).length });
  const known = around.map(countOf).sort((a, b) => b.count - a.count)[0]!;
  const others = common.map((ways) => countOf(middleOf(ways))).filter(({ count }) => count > Math.max(1, known.count * times));
  const best = others.sort((a, b) => b.count - a.count)[0] ?? known;
  return best.count > 0 ? best : undefined;
}

/** What is alone with what `by` says of it. */
function onlyOnes(nodes: Node[], by: (node: Node) => string): Map<string, Node> {
  return new Map([...Map.groupBy(nodes, by)].flatMap(([key, same]) => (key && same.length === 1 ? [[key, same[0]!] as const] : [])));
}

/** The middle one of each coordinate, so one that lies a little off doesn't count. */
const middleOf = (ways: Point[]) => tidy([0, 1, 2].map((axis) => ways.map((way) => way[axis]!).sort((a, b) => a - b)[ways.length >> 1]!) as Point);

type Standing = Pick<Node, "contents" | "center">;
/** Looks up what has the same contents as `node` and stands where it would be after `shift`, the nearest first. */
export function placesOf<N extends Standing>(nodes: N[]): (node: Standing, shift: Point) => N[] {
  const cells = Map.groupBy(nodes, (node) => cellOf(node, node.center.map((value) => Math.floor(value / CELL)) as Point));
  return (node, shift) => {
    const place = node.center.map((value, axis) => value + shift[axis]!) as Point;
    const [xs, ys, zs] = place.map((value) => [...new Set([Math.floor((value - NEAR) / CELL), Math.floor((value + NEAR) / CELL)])]) as [number[], number[], number[]];
    const near = xs.flatMap((x) => ys.flatMap((y) => zs.flatMap((z) => cells.get(cellOf(node, [x, y, z])) ?? [])));
    const far = (other: N) => length(minus(other.center, place));
    return near.filter((other) => far(other) < NEAR).sort((a, b) => far(a) - far(b));
  };
}

const cellOf = (node: Standing, [x, y, z]: Point) => `${x},${y},${z},${node.contents}`;
