import type { Block, Box, Feature, Part, Problem } from "./resolve.ts";
import { type Grade, gradeOf, isFlatBar, nearTubes, sectionOf, throatFor } from "./steel.ts";

// What a welded part is put together from, piece by piece, with the weld each of them gets. Where the seams run is read from the real
// solids on the Python side: here is only what the plan's numbers say.

/** One piece. `block` is its place among the part's blocks, or `wedge` the name of its rib. `grow`: what is added to a size of it, since a face of it is milled after welding. */
export type Piece = { name: string; block: number | null; wedge: string | null; kind: "tube" | "plate" | "flat" | "round" | "rib"; size: string; length: number | null; material: string | null; thick: number; kg: number | null; mark: number };
export type Weldment = {
  pieces: Piece[];
  /** What the plan wants of a weld, by the marks of its two pieces. */
  welds: { of: [number, number]; a: number | null; length: number | null; gap: number | null; sides: "one" | "both" | null; why: string }[];
  /** Throat in mm for each two pieces, by their places in `pieces`. */
  throats: number[][];
  /** Ports whose faces are milled after welding. */
  milled: string[];
  grade: Grade | null;
};

/** What is added where a face is milled after welding, in mm. */
const ALLOWANCE = 3;
const mm = (x: number) => String(Number(x.toFixed(1)));
const sizesOf = ({ from, to }: Box) => from.map((x, k) => to[k]! - x);

/** The ports of a part whose faces must be cut true once it is welded: those with a tolerance or a finish of their own, and the datums these are measured from. */
export function milledPorts(part: Pick<Part, "ports">): string[] {
  const asked = part.ports.filter(({ controls, ra, hole }) => !hole && (controls.length > 0 || ra));
  const datums = new Set(asked.flatMap(({ controls }) => controls.flatMap(({ to }) => to)));
  return part.ports.filter((port) => asked.includes(port) || (port.datum && datums.has(port.datum.letter) && !port.hole)).map(({ name }) => name);
}

/** How much longer each side of a box is cut, by what of it is milled afterwards. */
function grown(part: Part, box: Box, milled: readonly string[]): number[] {
  return [0, 1, 2].map((k) => ALLOWANCE * part.ports.filter(({ name, at, out }) => milled.includes(name) && Math.abs(out[k]!) > 0.5 && Math.abs(at[k]! - (out[k]! > 0 ? box.to : box.from)[k]!) < 0.05 && [0, 1, 2].every((i) => i === k || (at[i]! > box.from[i]! - 0.05 && at[i]! < box.to[i]! + 0.05))).length);
}
/** The kg of so many mm³ of the part. Null when nobody knows its material. */
const weighs = ({ density }: Part, mm3: number) => (density === null ? null : mm3 * density * 1e-6);
const plus = (by: number) => (by > 0 ? ` (+${by})` : "");

function pieceOf(part: Part, block: Block, at: number, milled: readonly string[], grade: Grade | null): Omit<Piece, "mark"> {
  const base = { block: at, wedge: null, material: part.material };
  if (block.shape === "box") {
    const wide = sizesOf(block);
    const more = grown(part, block, milled);
    if (block.tube) {
      const { axis, t, code, standard } = block.tube;
      const along = axis.findIndex((x) => Math.abs(x) > 0.5);
      const kg = weighs(part, sectionOf(block.tube).area * wide[along]!);
      return { ...base, name: block.name ?? "Tube", kind: "tube", size: `${code}${standard ? ` ${standard}` : ""}`, length: wide[along]! + more[along]!, material: grade?.tube ?? part.material, thick: t, kg };
    }
    const order = [0, 1, 2].sort((a, b) => wide[b]! - wide[a]!);
    const [long, mid, thin] = order as [number, number, number];
    const flat = isFlatBar(wide[mid]!, wide[thin]!) && wide[long]! > 2 * wide[mid]!;
    const kg = weighs(part, wide[0]! * wide[1]! * wide[2]!);
    if (flat) return { ...base, name: block.name ?? "Flat bar", kind: "flat", size: `${mm(wide[mid]!)} x ${mm(wide[thin]!)}${plus(more[thin]!)}`, length: wide[long]! + more[long]!, thick: wide[thin]!, kg };
    return { ...base, name: block.name ?? "Plate", kind: "plate", size: order.map((k) => `${mm(wide[k]!)}${plus(more[k]!)}`).join(" x "), length: null, thick: wide[thin]!, kg };
  }
  const kg = weighs(part, (Math.PI * (block.d ** 2 - block.bore ** 2) * block.length) / 4);
  const wall = block.bore ? (block.d - block.bore) / 2 : Infinity;
  if (block.tube) return { ...base, name: block.name ?? "Tube", kind: "tube", size: `${block.tube.code}${block.tube.standard ? ` ${block.tube.standard}` : ""}`, length: block.length, material: grade?.tube ?? part.material, thick: wall, kg };
  return { ...base, name: block.name ?? (block.length < block.d / 2 ? "Disc" : "Round bar"), kind: "round", size: `ø${mm(block.d)}${block.bore ? ` / ø${mm(block.bore)}` : ""}`, length: block.length, thick: Math.min(wall, block.bore ? Infinity : block.d, block.length), kg };
}

/** The pieces of a welded part. Those that are cut alike share a mark. */
export function weldmentOf(part: Part, asked: readonly { of: readonly [string, string]; a?: number; length?: number; gap?: number; sides?: "one" | "both"; why: string }[] = []): Weldment {
  const grade = gradeOf(part.material);
  const milled = milledPorts(part);
  const raw = [
    ...part.blocks.map((block, at) => pieceOf(part, block, at, milled, grade)),
    ...part.features.filter((one): one is Extract<Feature, { kind: "wedge" }> => one.kind === "wedge").map((one): Omit<Piece, "mark"> => {
      const [a, b] = one.legs.map((leg) => Math.hypot(...leg)) as [number, number];
      return { name: named(one.name), block: null, wedge: one.name, kind: "rib", size: `${mm(Math.max(a, b))} x ${mm(Math.min(a, b))} x ${mm(one.thick)}`, length: null, material: part.material, thick: one.thick, kg: weighs(part, (a * b * one.thick) / 2) };
    }),
  ];
  const marks = new Map<string, number>();
  const pieces = raw.map((one): Piece => {
    const key = `${one.kind} ${one.size} ${one.length?.toFixed(2)}`;
    if (!marks.has(key)) marks.set(key, marks.size + 1);
    return { ...one, mark: marks.get(key)! };
  });
  const find = (name: string) => {
    const found = pieces.findIndex((one) => one.name === name || one.wedge === name);
    if (found < 0) throw new Error(`its weld is of "${name}", and it has no such piece. It has: ${pieces.map((one) => one.wedge ?? one.name).join(", ")}`);
    return found;
  };
  return {
    pieces,
    welds: asked.map(({ of, a, length, gap, sides, why }) => ({ of: [find(of[0]), find(of[1])], a: a ?? null, length: length ?? null, gap: gap ?? null, sides: sides ?? null, why })),
    throats: pieces.map((one) => pieces.map((other) => throatFor(Math.min(one.thick, other.thick), Math.max(one.thick, other.thick)))),
    milled,
    grade,
  };
}
/** "rib_left" as an engineer writes it. */
const named = (id: string) => (id[0]!.toUpperCase() + id.slice(1)).replaceAll("_", " ");

/** Four walls of plate round a hollow, where one buys a tube: the places of the blocks, and the hollow's outside and wall. */
function boxOfPlates(part: Part): { blocks: number[]; b: number; h: number; t: number } | null {
  const plates = part.blocks.flatMap((block, at) => (block.shape === "box" && !block.tube ? [{ at, ...block }] : []));
  for (const k of [0, 1, 2]) {
    const [u, v] = [0, 1, 2].filter((i) => i !== k) as [number, number];
    const thin = (i: number, j: number) => plates.filter(({ from, to }) => to[i]! - from[i]! < (to[j]! - from[j]!) / 3 && to[i]! - from[i]! < (to[k]! - from[k]!) / 2);
    const [walls, others] = [thin(u, v), thin(v, u)];
    for (const a of walls)
      for (const b of walls) {
        if (a.to[u]! >= b.from[u]!) continue;
        const near = (x: number, y: number, t: number) => Math.abs(x - y) < t + 0.1;
        const t = a.to[u]! - a.from[u]!;
        // The two others reach from one of these to the other, at both their ends.
        const ends = (["from", "to"] as const).map((end) => others.find((one) => near(one.from[u]!, a.from[u]!, t) && near(one.to[u]!, b.to[u]!, t) && near(one[end][v]!, a[end][v]!, t) && Math.min(one.to[k]!, a.to[k]!, b.to[k]!) - Math.max(one.from[k]!, a.from[k]!, b.from[k]!) > (a.to[k]! - a.from[k]!) / 2));
        if (!ends[0] || !ends[1] || ends[0] === ends[1]) continue;
        const all = [a, b, ends[0], ends[1]];
        const wide = [u, v].map((i) => Math.max(...all.map(({ to }) => to[i]!)) - Math.min(...all.map(({ from }) => from[i]!))) as [number, number];
        return { blocks: all.map(({ at }) => at + 1).sort((x, y) => x - y), b: wide[0], h: wide[1], t };
      }
  }
  return null;
}

/** What is usual for tubes, and may be left with a reason. */
export function tubeFaults(parts: readonly Part[]): Problem[] {
  return parts.filter(({ kind }) => kind === "made").flatMap((part): Problem[] => {
    const may = { rule: "tube" as const, parts: [part.id] };
    const reason = 'If you want it so, say so in `choices`: rule "tube", with its reason';
    const plates = boxOfPlates(part);
    const walls = plates ? [{ about: part.id, may, text: `its blocks ${plates.blocks.join(", ")} are four plates round a hollow of ${mm(plates.b)} x ${mm(plates.h)} mm, and nobody builds that where a tube does it. Use one block \`shape: "tube"\` in their place. Near to it on the list: ${nearTubes(plates.b, plates.h, plates.t).join(", ")}. ${reason}` }] : [];
    const odd = part.blocks.flatMap(({ tube }) => (tube && !tube.standard ? [{ about: part.id, may, text: `no shop keeps a tube ${tube.code}. Near to it on the list: ${nearTubes(tube.b, tube.h, tube.t, tube.form === "round").join(", ")}. ${reason}` }] : []));
    return [...walls, ...odd];
  });
}
