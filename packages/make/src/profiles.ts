import { entriesOf, entryOf, type EntryOf, type Slot, slotOf } from "./catalogue.ts";

// Aluminium profiles of the catalogue, and what the program works out from them.

export type Profile = EntryOf<"profile">;

/** One by its id. */
export const profileOf = (id: unknown): Profile | null => entryOf("profile", id);
/** Every one that has the same outside and slots and comes from the same maker, itself too. */
export const typesOf = (id: unknown): Profile[] => {
  const one = profileOf(id);
  return one ? entriesOf("profile").filter(({ maker, w, d, slot }) => maker === one.maker && w === one.w && d === one.d && slot === one.slot) : [];
};
/** The usual one of a size and a type. */
export function profileFor(size: string, type: string): Profile {
  const sized = entriesOf("profile").filter((one) => one.size === size);
  if (sized.length === 0) throw new Error(`there is no profile ${size} in the catalogue. Ask \`show_ports\` for one with \`need\``);
  const found = sized.find((one) => one.type === type);
  if (!found) throw new Error(`the profile ${size} comes only as ${[...new Set(sized.map((one) => one.type))].join(" and ")}`);
  return found;
}

/** What one looks for: an outside size, a slot, or a load in N in the middle of a beam held at both ends, with its length. */
export type ProfileNeed = { size?: string; slot?: number; load?: number; span?: number };
/** More of them than this is no answer. */
const MOST = 6;
const G = 9.81;
const short = (value: number) => String(Number(value.toPrecision(2)));
/** The few that fit best: those that hold come first, and of them the lightest. With each what it does under the load, its own weight too. */
export function profilesFor({ size, slot, load = 0, span = 0 }: ProfileNeed): string[] {
  const found = entriesOf("profile")
    .filter((one) => (!size || one.size === size) && (!slot || Math.abs(slotOf(one.slot).wide - slot) < 0.05))
    .map((one) => {
      const own = one.area * span * one.metal.density * G;
      const ways = ([["x", one.iy, one.wy], ["y", one.ix, one.wx]] as const).map(([push, i, w]) => ({ push, sag: ((load / 48 + own / 76.8) * span ** 3) / (one.metal.e * i), stress: ((load / 4 + own / 8) * span) / w }));
      return { one, ways, best: ways.reduce((a, b) => (a.sag <= b.sag ? a : b)) };
    })
    // Our own limits: a 500th of its length, and two thirds of what the metal bears.
    .map((row) => ({ ...row, holds: row.best.sag <= span / 500 + 1e-9 && row.best.stress <= row.one.metal.yield / 1.5 }))
    .sort((a, b) => Number(b.holds) - Number(a.holds) || a.one.area - b.one.area);
  if (found.length === 0) return ["There is no such profile in the catalogue."];
  const rows = found.slice(0, MOST).map(({ one, ways, holds }) => {
    const bent = span > 0 && `${holds ? "holds" : "too weak"}: ${ways.map(({ push, sag, stress }) => `pushed along ${push} it bends ${short(sag)} mm with ${short(stress)} N/mm²`).join(", ")}`;
    return [`entry "${one.id}": ${one.short} ${one.code}, ${one.size} ${one.type}, slot ${slotOf(one.slot).wide} mm, ${short(one.area * 1000 * one.metal.density)} kg/m`, bent].filter(Boolean).join("; ");
  });
  return [...rows, ...(found.length > MOST ? [`and ${found.length - MOST} more: say more of what you need`] : [])];
}

/** Where the middles of the slots are across a side of this width. */
export function lanes(width: number, cell: number): number[] {
  const n = Math.round(width / cell);
  return Array.from({ length: n }, (_, k) => (k - (n - 1) / 2) * cell);
}

/** How wide half a slot is at a depth. Where a step is, the narrow side counts. */
export function slotAt({ line }: Slot, depth: number): number {
  let half = Infinity;
  line.slice(1).forEach(([to, b], k) => {
    const [from, a] = line[k]!;
    if (depth < from - 1e-9 || depth > to + 1e-9) return;
    if (to - from > 1e-9) half = Math.min(half, a + ((b - a) * (depth - from)) / (to - from));
  });
  return Number.isFinite(half) ? half : 0;
}
export const deepOf = ({ line }: Slot) => line.at(-1)![0];
/** How wide the mouth of a slot is at its narrowest, half of it. */
export const mouthOf = ({ line, lip }: Slot) => Math.min(...line.filter(([depth]) => depth < lip + 0.01).map(([, half]) => half));
