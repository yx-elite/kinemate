import { add, type Box, boxOfBlock, boxOfBoxes, type Matrix, placedBox, type Resolved, type Vec } from "@kinemate/make";
import type { MakeReach } from "@kinemate/viewer";
import { type Insert, insertsOf, meets, timed } from "./ways-in";

// The machine pulled apart: every part stands out of its place along the way it comes in, as far as it takes to be clear of all
// that went in before it. What sits on another part goes along with it. Sums only, and the same ways and the same order as in Replay.

/** The room left between two parts that stand apart, as a share of the machine's longest side, and between a screw and the washer under it. In mm at least. */
const GAP = { part: 0.05, small: 0.012, least: 6 };
/** All of it goes together in this many seconds at most, and a small machine in less. */
const MOST = 14;

/** A copy that stands apart: the one it goes along with, which way and how far from there, and when it slides home, in seconds. */
type Apart = { on: string | null; way: Vec; far: number; slides: number; home: number };
export type Exploded = { copies: ReadonlyMap<string, Apart>; /** When each part goes on, for the words beside the slider. */ steps: { part: string; at: number }[]; long: number; reach: MakeReach };

const AXES = [0, 1, 2] as const;
const NOWHERE: Vec = [0, 0, 0];
const shifted = ({ from, to }: Box, by: Vec): Box => ({ from: add(from, by), to: add(to, by) });

/** Pulls `machine` apart, without the parts in `hidden`: they take no room and no time, and stay at their place on what carries them. */
export function explodedOf(machine: Resolved, hidden: ReadonlySet<string>): Exploded {
  const all = new Map(machine.parts.flatMap((part) => part.copies.map((copy) => [copy.id, { copy, boxes: part.blocks.map((block) => placedBox(boxOfBlock(block), copy.place)) }] as const)));
  const inserts = insertsOf(machine, hidden);
  const whole = boxOfBoxes([...all.values()].flatMap(({ boxes }) => boxes));
  const long = Math.max(...AXES.map((i) => whole.to[i] - whole.from[i]));
  const gapOf = ({ small }: Insert) => Math.max(GAP.least, long * (small === null ? GAP.part : GAP.small));
  /** How far each copy stands from its place, and the boxes of all that stand there already. */
  const offsets = new Map<string, Vec>();
  const standing: Box[] = [];
  const out: Insert[] = [];
  const ons = new Map<string, string | null>();
  /** What a copy sits on, or what that sits on when it is hidden. */
  const carrierOf = (id: string, own: ReadonlySet<string>): string | null => {
    const on = all.get(id)!.copy.on;
    return on === null || !all.has(on) ? null : !own.has(on) && offsets.has(on) ? on : carrierOf(on, own);
  };
  for (const insert of inserts) {
    const own = new Set(insert.copies.map(({ id }) => id));
    /** What carries the piece, if that went on before it. */
    const on = insert.copies.map(({ id }) => carrierOf(id, own)).find((id) => id !== null) ?? null;
    const base = offsets.get(on ?? "") ?? NOWHERE;
    const [{ way, far: free }] = insert.copies as [Insert["copies"][number]];
    const boxes = insert.copies.flatMap(({ id }) => all.get(id)!.boxes).map((box) => shifted(box, base));
    const gap = gapOf(insert);
    // What has no straight way out stays where it is: nothing ever goes through another part.
    let far = free > 0 && standing.length > 0 ? gap : 0;
    for (let tries = 0; far > 0 && tries < 200; tries++) {
      const past = Math.max(0, ...boxes.flatMap((box) => standing.flatMap((other) => {
        const met = meets(box, other, way);
        // Clear, with the gap between them: before it, or past it.
        return met && met[1] + gap > far && met[0] - gap < far ? [met[1] + gap] : [];
      })));
      if (past <= far) break;
      far = past;
    }
    const offset = add(base, way, far);
    for (const { id } of insert.copies) {
      offsets.set(id, offset);
      ons.set(id, on);
    }
    standing.push(...boxes.map((box) => shifted(box, add(NOWHERE, way, far))));
    out.push({ ...insert, copies: insert.copies.map((copy) => ({ ...copy, way, far })) });
  }
  const { entries, steps, long: takes } = timed(machine, out.filter(({ copies }) => copies[0]!.far > 0), MOST);
  const copies = new Map<string, Apart>();
  for (const { copy, way, far, slides, home } of entries) copies.set(copy, { on: ons.get(copy) ?? null, way: [...way], far, slides, home });
  // What stays, and what is hidden, goes along with what it sits on.
  for (const [id, { copy }] of all) if (!copies.has(id)) copies.set(id, { on: ons.get(id) ?? copy.on, way: NOWHERE, far: 0, slides: 0, home: 0 });
  return { copies, steps, long: takes, reach: boxOfBoxes(standing.length > 0 ? standing : [whole]) };
}

/** Where each copy stands against its place at `seconds`: at 0 all are apart. */
export function apartAt({ copies }: Exploded, seconds: number): Record<string, Matrix> {
  const found = new Map<string, Vec>();
  const offset = (id: string): Vec => {
    const known = found.get(id);
    if (known) return known;
    const one = copies.get(id);
    if (!one) return NOWHERE;
    // Quick at first, then a soft stop, as everywhere.
    const left = one.far > 0 ? (1 - Math.min(1, Math.max(0, (seconds - one.slides) / (one.home - one.slides)))) ** 3 : 0;
    const at = add(one.on === null ? NOWHERE : offset(one.on), one.way, one.far * left);
    found.set(id, at);
    return at;
  };
  return Object.fromEntries([...copies.keys()].map((id) => { const [x, y, z] = offset(id); return [id, [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z]]; }));
}
