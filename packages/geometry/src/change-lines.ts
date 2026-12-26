import type { ChangeCounts, ChangeLine } from "@kinemate/schema";
import { movedPoint, type Move } from "@kinemate/schema/moves";
import type { KeptMotion } from "./keep-motion.ts";
import { placesOf } from "./pair-up.ts";
import { type Fate, follows, grouped, holderOf, named, type PartIndex, touch, turns, waysOf } from "./part-fates.ts";
import { minus, tidy } from "./part-pose.ts";
import type { Point } from "./part-tree.ts";

type Kind = ChangeLine["kind"];
/** The order of the list: what is gone and what is new first, and names last. */
const KINDS: readonly Kind[] = ["removed", "added", "reshaped", "moved", "regrouped", "renamed"];
/** The ways parts went that get a line each. Whoever moved more than this many things apart from each other reads no such list. */
const WAYS = 20;

/** The one thing to say of a part that is in both revisions: what matters most. */
function saidOf({ now, pair }: Fate): Kind | undefined {
  if (!now || !pair) return undefined;
  return pair.reshaped ? "reshaped" : pair.moved ? "moved" : pair.regrouped ? "regrouped" : pair.renamed ? "renamed" : undefined;
}

/** What holds `path`, or undefined when only the machine itself does, which says nothing about it. */
const groupAround = (path: string) => (holderOf(path)?.includes("/") ? holderOf(path) : undefined);

/**
 * What else changed, in few lines: all that no question is about already.
 *
 * - Parts that went the same way are one line, wherever they are, so a cabinet of 200 parts is one, and
 *   so is all that stands behind a conveyor that got longer. After the 20 ways most of them went, the
 *   others share one line that names no way.
 * - Parts with a new shape are one line for each sub-assembly they are in, and so are parts with only a
 *   new name or in another sub-assembly.
 * - What was removed or added is one line for all that touches or stood in one sub-assembly, such as a
 *   lamp with its bracket and its screws.
 *
 * A sub-assembly stands for its parts when more than half of them changed so.
 */
export function changeLines({ match, older, newer, fates, asked, drawnElsewhere, machineWent }: KeptMotion): ChangeLine[] {
  const lines: ChangeLine[] = [];
  const told = Map.groupBy([...fates.values()].filter(({ old, now }) => !asked.has(old.path) && !asked.has(now?.path ?? "")), saidOf);
  const line = (kind: Kind, parts: readonly Fate[], more: Pick<ChangeLine, "by" | "turned"> = {}) => {
    const [old, now] = [named(parts.map((fate) => fate.old.path), older, { most: true }), named(parts.map((fate) => fate.now!.path), newer, { most: true })];
    lines.push({ kind, old, new: now, parts: parts.length, ...more });
  };

  // A machine that turned as one is one of the ways below, with how far it went in it.
  const shift: Point = turns(machineWent) ? [0, 0, 0] : match.shift;
  if (shift.some((by) => by !== 0)) line("moved", [...fates.values()].filter(({ now }) => now), { by: shift });
  const copyAt = placesOf([...newer.part.values()].map(({ shape, center }) => ({ contents: shape, center })));
  /** Copies of one part stand in for each other: when one of them is where this one would have gone, this one went there. */
  const standsThere = ({ old, now }: Fate, way: Move) => copyAt({ contents: now!.shape, center: movedPoint(way, old.center) as Point }, [0, 0, 0]).length > 0;
  let left = (told.get("moved") ?? []).filter(({ old }) => !drawnElsewhere.has(old.path));
  for (let ways = 0; ways < WAYS && left.length > 0; ways++) {
    const way = waysOf(left)[0]!;
    const { true: went = [], false: others = [] } = Object.groupBy(left, (fate) => `${follows(fate, way) || standsThere(fate, way)}`);
    left = others;
    const [{ old }] = went as [Fate, ...Fate[]];
    const turned = went.some(({ pair }) => pair!.moved!.turned);
    line("moved", went, { by: tidy(minus(minus(movedPoint(way, old.center) as Point, old.center), shift)), ...(turned && { turned }) });
  }
  if (left.length > 0) line("moved", left);
  for (const kind of ["reshaped", "regrouped", "renamed"] as const) {
    const parts = new Map((told.get(kind) ?? []).map((fate) => [fate.now!.path, fate]));
    // A sub-assembly has a line of its own, and so has a part that is in none.
    const names = named(parts.keys(), newer, { most: true });
    for (const same of Map.groupBy(names, (name) => (newer.part.has(name) ? (groupAround(name) ?? name) : name)).values()) line(kind, same.flatMap(newer.under).flatMap((part) => parts.get(part) ?? []));
  }

  const said = new Set(lines.flatMap((one) => one.new));
  for (const pair of match.assemblies) {
    const kind = pair.regrouped ? "regrouped" : pair.renamed ? "renamed" : undefined;
    // The machine's own name often holds the revision, so a new one says nothing.
    if (kind && holderOf(pair.new) !== undefined && !said.has(pair.new)) lines.push({ kind, old: [pair.old], new: [pair.new], parts: newer.under(pair.new).length });
  }
  for (const parts of clusters(match.removed.parts.filter((part) => !asked.has(part)), older)) lines.push({ kind: "removed", old: named(parts, older), new: [], parts: parts.length });
  for (const parts of clusters(match.added.parts.filter((part) => !asked.has(part)), newer)) lines.push({ kind: "added", old: [], new: named(parts, newer), parts: parts.length });
  return lines.sort((a, b) => KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind) || b.parts - a.parts);
}

/** `parts` that only one revision has, together when they touch or one sub-assembly holds them and others too. */
function clusters(parts: readonly string[], index: PartIndex): string[][] {
  const only = new Set(parts);
  const around = (path: string): string | undefined => {
    const holder = groupAround(path);
    return holder !== undefined && index.under(holder).every((part) => only.has(part)) ? around(holder) : holder;
  };
  const placed = parts.map((path) => ({ path, part: index.part.get(path)!, held: around(path) }));
  return grouped(placed, (a, b) => (a.held !== undefined && a.held === b.held) || touch(a.part, b.part)).map((group) => group.map(({ path }) => path));
}

/** How many parts changed, and how. A machine that is drawn somewhere else as a whole has a line that says so, and changes none of its parts. */
export function changeCounts({ match, older, fates }: KeptMotion): ChangeCounts {
  const said = [...fates.values()].map(saidOf);
  const count = (kind: Kind) => said.filter((one) => one === kind).length;
  const [moved, reshaped, removed] = [count("moved"), count("reshaped"), match.removed.parts.length];
  return { same: older.part.size - moved - reshaped - removed, moved, reshaped, added: match.added.parts.length, removed };
}
