import type { Resolved, Vec } from "@kinemate/make";
import { type MakeEntry, NEVER } from "@kinemate/viewer";
import { insertsOf, scheduled, smallOn } from "./ways-in";

// How a machine comes together while Kinora makes it, and how it changes, sums only. What the page knows at each moment goes in, what was on its way stays on its
// way, and out come the ways of all that isn't simply there. So nothing moves that isn't really done, and nobody waits for a movement.

/** What stands at the place of a copy: its "real" shape, the simple "block" of the plan, or only its "outline", as nobody has made it yet. */
export type Stands = "real" | "block" | "outline";
type Place = Resolved["parts"][number]["copies"][number]["place"];
/** One copy as the page has it now. `shape` is what its part looks like: another one is another shape. */
export type Seen = { stands: Stands; place: Place; shape: unknown; small: boolean };
/** All that is there or on its way, by the copies' ids, and the entries of those that aren't just there. Its seconds are the clock's. */
export type Live = { machine: Resolved; seen: ReadonlyMap<string, Seen>; entries: ReadonlyMap<string, MakeEntry> };
/** How a change shows: a changed part goes "out" and comes back changed, a size that is set changes "in" its place, and one that is being pulled changes "now", with no movement at all. */
export type Change = "out" | "in" | "now";

/** How long a block takes to become an outline, and to come back, and how long a part glides that follows another one, in seconds. */
const [FADES, GLIDES] = [0.45, 0.6];
/** Many that are done at once come in this many seconds at most. */
const MOST = 4;
/** A part that is changed goes out in this long and fades at its end. Its screws go first, and the next part starts a little later than the one before. In seconds. */
const LEAVES = { part: 0.5, small: 0.32, fades: 0.2, apart: 0.14 };
/** Less than this, in mm, is no move. */
const SAME = 0.01;

const UP: Vec = [0, 0, 1];
const planned = (copy: string, small: boolean): MakeEntry => ({ copy, way: UP, far: 0, small, from: NEVER, slides: NEVER, home: NEVER });
/** Whether it is on its way or still goes away at `now`. */
const moves = ({ out, home }: MakeEntry, now: number) => (home < NEVER ? now < home : out !== undefined && now < out.hidden);
/** How far `place` is from `from`, or nothing when it also turned. */
function between(from: Place, place: Place): Vec | null {
  if (from === place) return [0, 0, 0];
  for (const k of [0, 1, 2, 4, 5, 6, 8, 9, 10]) if (Math.abs(from[k]! - place[k]!) > 1e-4) return null;
  return [from[3] - place[3], from[7] - place[7], from[11] - place[11]];
}
/** Where a copy that glides is at `now`, from its place. */
const gliding = (entry: MakeEntry | undefined, now: number): Vec => {
  if (!entry?.glides || now >= entry.home) return [0, 0, 0];
  const far = entry.far * (1 - Math.max(0, (now - entry.slides) / (entry.home - entry.slides))) ** 3;
  return [entry.way[0] * far, entry.way[1] * far, entry.way[2] * far];
};

/** How what changed or is gone leaves `was`, with the small things that hold it: those first, then the parts, each on the way it once came. */
function leaving(was: Live, goes: ReadonlySet<string>, now: number): Map<string, MakeEntry> {
  const there = new Set([...was.seen].filter(([, { stands }]) => stands !== "outline").map(([copy]) => copy));
  const comes = new Set([...goes, ...smallOn(was.machine, goes)].filter((copy) => there.has(copy)));
  const inserts = insertsOf(was.machine, undefined, { here: new Set([...there].filter((copy) => !comes.has(copy))), comes });
  const [little, parts] = [inserts.filter(({ small }) => small !== null), inserts.filter(({ small }) => small === null).reverse()];
  const after = little.length > 0 ? LEAVES.small + LEAVES.fades : 0;
  const out = new Map<string, MakeEntry>();
  const leave = ({ copies }: (typeof inserts)[number], from: number, takes: number) => {
    for (const { id, way, far } of copies) out.set(id, { ...planned(id, was.seen.get(id)!.small), out: { way, far, from, gone: from + (far > 0 ? takes : 0), hidden: from + (far > 0 ? takes : 0) + LEAVES.fades } });
  };
  for (const one of little) leave(one, now, LEAVES.small);
  parts.forEach((one, k) => leave(one, now + after + k * LEAVES.apart, LEAVES.part));
  return out;
}

/**
 * What is there at `now`, in seconds, when the copies are as `seen` says. `was` is the last one: with none, all stand there at once, as after a reload.
 * A copy that wasn't made and now is comes in on its own way, and those that came together from the floor up. A small one waits for the part it holds.
 */
export function nextLive(was: Live | null, machine: Resolved, seen: ReadonlyMap<string, Seen>, change: Change, now: number): Live {
  const all = new Map(seen);
  const entries = new Map<string, MakeEntry>();
  const goes = new Set<string>();
  if (was && change === "out")
    for (const [copy, before] of was.seen) {
      const next = seen.get(copy);
      if (before.stands === "real" && (!next || next.stands === "outline" || (next.stands === "real" && next.shape !== before.shape && before.shape !== undefined))) goes.add(copy);
    }
  const leaves = was && goes.size > 0 ? leaving(was, goes, now) : new Map<string, MakeEntry>();
  /** What is there, or nearly, and what may come now. */
  const [here, comes] = [new Set<string>(), new Set<string>()];
  /** Until when something is on its way already, or on its way out. */
  let busy = now;
  // What is gone from the plan stays until it is out.
  for (const [copy, entry] of [...(was?.entries ?? []), ...leaves]) if (!seen.has(copy) && entry.out && now < entry.out.hidden) entries.set(copy, entry);
  for (const [copy, next] of seen) {
    const before = was?.seen.get(copy);
    const entry = leaves.get(copy) ?? was?.entries.get(copy);
    const waits = before?.stands === "outline" || leaves.has(copy);
    if (next.stands === "outline") {
      if (!before || waits || change !== "out") entries.set(copy, entry && !entry.glides ? entry : planned(copy, next.small));
      else entries.set(copy, { ...planned(copy, next.small), out: { way: UP, far: 0, from: now, gone: now, hidden: now + FADES } });
      continue;
    }
    if (waits && next.stands === "block") {
      here.add(copy);
      entries.set(copy, { ...planned(copy, next.small), from: now, slides: now + FADES, home: now + FADES });
      continue;
    }
    // One that waits for its turn is planned anew with those that came since.
    if (next.stands === "real" && (waits || (entry && !entry.glides && entry.from > now && entry.home < NEVER))) {
      comes.add(copy);
      if (entry?.out && entry.out.hidden > now) busy = Math.max(busy, entry.out.hidden);
      continue;
    }
    here.add(copy);
    const by = before && change !== "now" ? between(before.place, next.place) : null;
    if (by && Math.hypot(...by) > SAME) {
      // It follows another part, from wherever it is right then.
      const off = gliding(entry, now).map((x, i) => x + by[i]!) as unknown as Vec;
      const far = Math.hypot(...off);
      entries.set(copy, { copy, small: next.small, glides: true, way: [off[0] / far, off[1] / far, off[2] / far], far, from: now, slides: now, home: now + GLIDES });
    } else if (entry && change !== "now" && moves(entry, now)) {
      entries.set(copy, entry);
      if (!entry.glides) busy = Math.max(busy, entry.home);
    }
  }
  if (comes.size === 0) return { machine, seen: all, entries };
  const outOf = (copy: string) => {
    const out = (leaves.get(copy) ?? was?.entries.get(copy))?.out;
    return out && out.hidden > now ? out : undefined;
  };
  for (const entry of scheduled(machine, MOST, { here, comes }).entries) {
    comes.delete(entry.copy);
    entries.set(entry.copy, { ...entry, out: outOf(entry.copy), from: entry.from + busy, slides: entry.slides + busy, home: entry.home + busy });
  }
  // What it holds isn't there.
  for (const copy of comes) {
    const next = seen.get(copy)!;
    all.set(copy, { ...next, stands: "outline" });
    entries.set(copy, { ...planned(copy, next.small), out: outOf(copy) });
  }
  return { machine, seen: all, entries };
}

/** When the last movement of it is over, in seconds. */
export const stillAt = ({ entries }: Live): number => Math.max(0, ...[...entries.values()].map(({ home, out }) => (home < NEVER ? home : (out?.hidden ?? 0))));
/** The same with what is home by `now` simply there, and what left for good gone. */
export const settled = (live: Live, now: number): Live => ({ ...live, entries: new Map([...live.entries].filter(([copy, entry]) => moves(entry, now) || (entry.home === NEVER && live.seen.has(copy)))) });
/** The copies whose old shape is still on its way out at `now`. */
export const leavesAt = ({ entries }: Live, now: number) => new Set([...entries].filter(([, { out }]) => out && now < out.hidden).map(([copy]) => copy));
