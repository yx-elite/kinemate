import type { Box, Choice, Copy, Feature, Part, Problem, Resolved } from "./resolve.ts";
import { boxOfBlock, placedBox } from "./resolve.ts";
import { add, back, type Matrix, point, type Vec } from "./matrix.ts";

// Where two made parts lie on each other, and what becomes of their edges there. An edge in a joint stays sharp on both, so
// that two outer faces run on as one. Every other outer edge is broken by the program in the machine's one style.

/** Faces this near are one plane, and a joint shorter than this is none, in mm. */
const [SAME, SHORT] = [0.05, 1];
/** Two outer faces further apart than this are a step one sees and means, in mm. */
const STEP = 2;

/** An edge, from one end to the other. */
export type Edge = [Vec, Vec];
/** Two outer faces that end at a joint, side by side: `a` and `b` are copies, `at` the line where they meet in the machine, `out` the way both look, `over` the way from `b` to `a`, and `off` how far `a` stands out over `b`. */
export type Seam = { a: string; b: string; at: Edge; out: Vec; over: Vec; off: number };
/** What a joint does to the two parts: the edges of each that lie in it, in its own frame. */
export type Joined = { seams: Seam[]; edges: Map<string, { edge: Edge; with: string }[]> };

const level = (place: Matrix) => [0, 1, 2].every((r) => [0, 1, 2].every((c) => Math.abs(Math.abs(place[r * 4 + c]!) - Math.round(Math.abs(place[r * 4 + c]!))) < 1e-6));
const isPlates = (part: Part) => part.kind === "made" && part.blocks.some(({ shape }) => shape === "box");

/** Every copy of a made part with its boxes as they stand in the machine, when they stand level. */
function bodiesOf(machine: Pick<Resolved, "parts" | "joints">) {
  const moving = new Map<string, string>();
  for (const joint of machine.joints) for (const copy of joint.moves) moving.set(copy, `${moving.get(copy) ?? ""} ${joint.id}`);
  return machine.parts.filter(isPlates).flatMap((part) =>
    part.copies
      .filter(({ place }) => level(place))
      .map((copy) => ({ part, copy, moves: moving.get(copy.id) ?? "", boxes: part.blocks.filter(({ shape }) => shape === "box").map((block) => placedBox(boxOfBlock(block), copy.place)) })),
  );
}

/** Finds every joint of two made parts that stand still to each other, and what of them lies in it. */
export function joinedIn(machine: Pick<Resolved, "parts" | "joints">): Joined {
  const bodies = bodiesOf(machine);
  const seams: Seam[] = [];
  const edges: Joined["edges"] = new Map();
  const keep = (part: Part, copy: Copy, [from, to]: Edge, other: string) => {
    const home = back(copy.place);
    const own: Edge = [point(home, from), point(home, to)];
    const list = edges.get(part.id) ?? [];
    const same = (one: Edge) => near(one[0], own[0]) && near(one[1], own[1]);
    if (!list.some((one) => one.with === other && same(one.edge))) edges.set(part.id, [...list, { edge: own, with: other }]);
  };
  bodies.forEach((one, i) => {
    for (const other of bodies.slice(i + 1)) {
      if (one.moves !== other.moves || one.part === other.part && one.copy === other.copy) continue;
      for (const a of one.boxes)
        for (const b of other.boxes)
          for (const k of [0, 1, 2] as const) {
            // `up` lies on `low`, whichever of the two it is.
            for (const [up, low, upper, lower] of [[a, b, one, other], [b, a, other, one]] as const) {
              if (Math.abs(up.from[k]! - low.to[k]!) > SAME) continue;
              const [u, v] = [0, 1, 2].filter((n) => n !== k) as [number, number];
              if (shared(up, low, u) <= SHORT || shared(up, low, v) <= SHORT) continue;
              for (const [body, rival, box, against] of [[upper, lower, up, low], [lower, upper, low, up]] as const)
                for (const edge of edgesOf(box, k, box === up ? "from" : "to")) if (lies(edge, against)) keep(body.part, body.copy, edge.line, rival.part.id);
              for (const [n, along] of [[u, v], [v, u]] as const)
                for (const end of ["from", "to"] as const) {
                  const off = (up[end][n]! - low[end][n]!) * (end === "to" ? 1 : -1);
                  if (Math.abs(off) >= STEP) continue;
                  const flat = (x: number): Vec => [0, 1, 2].map((m) => (m === k ? low.to[k]! : m === n ? (up[end][n]! + low[end][n]!) / 2 : x)) as Vec;
                  seams.push({ a: upper.copy.id, b: lower.copy.id, at: [flat(Math.max(up.from[along]!, low.from[along]!)), flat(Math.min(up.to[along]!, low.to[along]!))], out: unit(n, end === "to" ? 1 : -1), over: unit(k, 1), off });
                }
            }
          }
    }
  });
  // Where a third part covers the line, or one of the two goes on past it, nobody sees two faces end there.
  return { seams: seams.filter((seam) => !bodies.some(({ boxes }) => boxes.some((box) => covers(box, seam)))), edges };
}

const near = (a: Vec, b: Vec) => Math.hypot(...add(a, b, -1)) < SAME;
const unit = (k: number, by: number) => [0, 1, 2].map((n) => (n === k ? by : 0)) as Vec;
const shared = (a: Box, b: Box, k: number) => Math.min(a.to[k]!, b.to[k]!) - Math.max(a.from[k]!, b.from[k]!);

/** The four edges of one face of a box: the face across `k` at its `end`. */
function edgesOf(box: Box, k: number, end: "from" | "to") {
  const [u, v] = [0, 1, 2].filter((n) => n !== k) as [number, number];
  return [[u, v], [v, u]].flatMap(([n, along]) =>
    (["from", "to"] as const).map((side) => {
      const spot = (way: "from" | "to") => [0, 1, 2].map((m) => (m === k ? box[end][k]! : m === n ? box[side][n!]! : box[way][m]!)) as Vec;
      return { line: [spot("from"), spot("to")] as Edge, n: n!, along: along! };
    }),
  );
}
/** Whether an edge in the plane of a joint lies on the face of the other part there, or a hair beside it, for more than a point. */
function lies({ line: [from, to], n, along }: ReturnType<typeof edgesOf>[number], face: Box): boolean {
  return from[n]! > face.from[n]! - STEP && from[n]! < face.to[n]! + STEP && Math.min(to[along]!, face.to[along]!) - Math.max(from[along]!, face.from[along]!) > SHORT;
}
/** Whether a box holds the line of a seam, a little way out of its faces. */
function covers(box: Box, { at: [from, to], out, off }: Seam): boolean {
  const spot = add([0, 1, 2].map((k) => (from[k]! + to[k]!) / 2) as Vec, out, Math.abs(off) / 2 + SAME);
  return spot.every((x, k) => x > box.from[k]! - 1e-6 && x < box.to[k]! + 1e-6);
}

const mm = (value: number) => Number(value.toFixed(2));
/** How wide an edge is broken, by how thick the plate is. */
const USUAL = [[6, 0.5], [20, 1], [40, 1.5], [Infinity, 2]] as const;
function widthFor(part: Part): number {
  const boxes = part.blocks.flatMap((block) => (block.shape === "box" ? [{ ...boxOfBlock(block), wall: block.tube?.t ?? Infinity }] : []));
  const thin = Math.min(...(boxes.length > 0 ? boxes.map(({ from, to, wall }) => Math.min(wall, ...from.map((x, k) => to[k]! - x))) : part.blocks.map((block) => (block.shape === "round" ? Math.min(block.length, (block.d - block.bore) / 2) : Infinity))));
  return boxes.length > 0 ? Math.min(thin / 4, USUAL.find(([most]) => thin <= most + SAME)![1]) : Math.min(0.5, thin / 4);
}

/** Whether a choice of the plan speaks of these parts. */
export const isChosen = (choices: readonly Choice[], rule: Choice["rule"], parts: readonly string[]) => choices.find((one) => one.rule === rule && (one.parts.length === 0 || parts.every((part) => one.parts.includes(part))));

/** The radius the corners of a part have that run along `k` in the machine. */
function cornerOf(part: Part, place: Matrix, k: number): number {
  const found = part.features.find((one): one is Extract<Feature, { kind: "corners" }> => one.kind === "corners" && Math.abs(place[k * 4 + "xyz".indexOf(one.axis)]!) > 0.99);
  return found?.r ?? 0;
}
const SIDES = ["x", "y", "z"];
const sideOf = (out: Vec) => `${out.some((x) => x > 0.5) ? "+" : "-"}${SIDES[out.findIndex((x) => Math.abs(x) > 0.5)]}`;

/** What is wrong where two outer faces end at a joint: they stand a little out of line, or their corners differ. */
function unevenIn(machine: Pick<Resolved, "parts">, seams: readonly Seam[]): Problem[] {
  const copies = new Map(machine.parts.flatMap((part) => part.copies.map((copy) => [copy.id, { part, copy }] as const)));
  const found = new Map<string, Problem>();
  const tell = (one: string, other: string, text: string) => {
    const parts = [one, other].map((id) => copies.get(id)!.part.id);
    const key = `${[...parts].sort().join()} ${text}`;
    if (!found.has(key)) found.set(key, { about: parts[0]!, text: `${text}. If you want it so, say so in \`choices\`: rule "step", with its reason`, may: { rule: "step", parts } });
  };
  const named = (id: string) => `"${copies.get(id)!.part.id}" (${copies.get(id)!.part.name})`;
  for (const { a, b, out, off } of seams) if (Math.abs(off) > SAME) tell(a, b, `${named(off > 0 ? a : b)} stands ${mm(Math.abs(off))} mm out past ${named(off > 0 ? b : a)} on the ${sideOf(out)} side, where their outer faces meet: almost in line. Give both the same place or size, off by exactly those ${mm(Math.abs(off))} mm now, or let one stand back by ${STEP} mm or more`);
  const flush = seams.filter(({ off }) => Math.abs(off) <= SAME);
  flush.forEach((one, i) => {
    for (const other of flush.slice(i + 1)) {
      if (one.a !== other.a || one.b !== other.b || Math.abs(one.out.reduce((sum, x, k) => sum + x * other.out[k]!, 0)) > 0.1 || !one.at.some((end) => other.at.some((spot) => near(end, spot)))) continue;
      const k = one.over.findIndex((x) => Math.abs(x) > 0.5);
      const [ra, rb] = [one.a, one.b].map((id) => cornerOf(copies.get(id)!.part, copies.get(id)!.copy.place, k)) as [number, number];
      if (Math.abs(ra - rb) > SAME) tell(one.a, one.b, `The corner of ${named(one.a)} (r ${mm(ra)}) runs on into that of ${named(one.b)} (r ${mm(rb)}), and the two differ. Give both the same`);
    }
  });
  return [...found.values()];
}

/** Whether a point lies in a round block. */
function inRound(block: Extract<Part["blocks"][number], { shape: "round" }>, spot: Vec): boolean {
  const from = add(spot, block.at, -1);
  const along = from.reduce((sum, x, k) => sum + x * block.axis[k]!, 0);
  const out = Math.hypot(...add(from, block.axis, -along));
  return along > 0 && along < block.length && out < block.d / 2 && out > block.bore / 2;
}

/** The corners of a pocket that a square part reaches into: a round cutter leaves them full, so it goes on into each. */
function relieved(machine: Pick<Resolved, "parts">) {
  const all = machine.parts.filter(({ kind }) => kind !== "product").flatMap((part) => part.copies.filter(({ place }) => level(place)).map((copy) => ({ part, copy, boxes: part.blocks.filter(({ shape }) => shape === "box").map((block) => placedBox(boxOfBlock(block), copy.place)) })));
  for (const part of machine.parts.filter(({ kind, build }) => kind === "made" && !build))
    for (const pocket of part.features) {
      if (pocket.kind !== "pocket" || pocket.r <= 0) continue;
      const up = pocket.opens.findIndex((x) => Math.abs(x) > 0.5);
      const [u, v] = [0, 1, 2].filter((k) => k !== up) as [number, number];
      const middle = pocket.from.map((x, k) => (x + pocket.to[k]!) / 2) as Vec;
      const solid = (spot: Vec) => part.blocks.some((block) => (block.shape === "box" ? spot.every((x, k) => x > block.from[k]! && x < block.to[k]!) : inRound(block, spot)));
      const relief: Vec[] = [];
      for (const ends of [["from", "from"], ["from", "to"], ["to", "from"], ["to", "to"]] as const) {
        const [pu, pv] = [pocket[ends[0]][u]!, pocket[ends[1]][v]!];
        const [su, sv] = [ends[0] === "from" ? 1 : -1, ends[1] === "from" ? 1 : -1];
        const beyond = (by: readonly [number, number]) => middle.map((x, k) => (k === u ? pu + by[0] : k === v ? pv + by[1] : Math.min(Math.max(x, part.box.from[k]! + SAME), part.box.to[k]! - SAME))) as Vec;
        if (!solid(beyond([-su * 0.1, sv * 0.1])) || !solid(beyond([su * 0.1, -sv * 0.1]))) continue;
        const reaches = part.copies.some((own) => {
          const home = back(own.place);
          return all.some(({ part: other, copy, boxes }) => copy !== own && boxes.some((box) => {
            const at = placedBox(box, home);
            if (Math.min(at.to[up]!, pocket.to[up]!) - Math.max(at.from[up]!, pocket.from[up]!) < SAME) return false;
            const gaps = [su * (at[ends[0]][u]! - pu), sv * (at[ends[1]][v]! - pv)] as const;
            const round = cornerOf(other, copy.place, own.place[up]! ** 2 > 0.9 ? 0 : own.place[4 + up]! ** 2 > 0.9 ? 1 : 2);
            return gaps.every((gap) => gap > -SAME && gap < pocket.r) && round + Math.hypot(...gaps.map((gap) => Math.max(0, pocket.r - gap - round))) > pocket.r + 1e-6;
          }));
        });
        if (reaches) relief.push(middle.map((x, k) => (k === u ? pu + su * pocket.r * Math.SQRT1_2 : k === v ? pv + sv * pocket.r * Math.SQRT1_2 : x)) as Vec);
      }
      if (relief.length > 0) pocket.relief = relief;
    }
}

/**
 * Gives every made part its edges: those in a joint sharp, every other outer one broken in the machine's one style, as wide on both where a
 * line runs on over two parts. Toothed ones keep their own, and who writes a shape by hand is told.
 */
export function finishThem(machine: Pick<Resolved, "parts" | "joints">, choices: readonly Choice[]): { seams: Seam[]; uneven: Problem[] } {
  const { seams, edges } = joinedIn(machine);
  const parts = machine.parts.filter((part) => part.kind === "made" && !part.features.some(({ kind }) => kind === "teeth"));
  const width = new Map(parts.map((part) => [part.id, widthFor(part)]));
  const partOf = (copy: string) => copy.split("#")[0]!;
  const pairs = seams.filter(({ off }) => Math.abs(off) <= SAME).map(({ a, b }) => [partOf(a), partOf(b)] as const).filter((pair) => pair.every((id) => width.has(id)));
  for (let changed = true; changed; ) {
    changed = false;
    for (const pair of pairs) {
      const least = Math.min(...pair.map((id) => width.get(id)!));
      for (const id of pair) if (width.get(id)! > least) ((changed = true), width.set(id, least));
    }
  }
  for (const part of parts) {
    const round = isChosen(choices, "round_edges", [part.id]);
    const own = round?.size ?? width.get(part.id)!;
    const inJoint = edges.get(part.id) ?? [];
    const grooveOf = (other: string) => isChosen(choices, "groove", [part.id, other]);
    part.features.push({
      kind: "edges",
      style: round ? "round" : "chamfer",
      width: own,
      sharp: inJoint.filter((one) => !grooveOf(one.with)).map(({ edge }) => edge),
      grooves: inJoint.flatMap((one) => (grooveOf(one.with) ? [{ line: one.edge, width: grooveOf(one.with)!.size ?? own }] : [])),
    });
  }
  relieved(machine);
  return { seams, uneven: unevenIn(machine, seams) };
}
