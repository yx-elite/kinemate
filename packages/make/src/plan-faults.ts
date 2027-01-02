import { add, dot, type Vec } from "./matrix.ts";
import { boxOfBlock, type Hole, type Part, type Port, type Problem, type Resolved } from "./resolve.ts";
import { followScrews } from "./screws.ts";
import { slotFaults } from "./slot-fit.ts";

/** Metal that must stay between two holes, and between a hole and the part's edge, in mm. */
const WALL = 1.5;

type Bore = { port: Port; hole: Hole; from: Vec; to: Vec; radius: number };

/** Each hole of a part as round pieces, the counterbore on its own. */
const boresOf = (part: Part): Bore[] =>
  part.ports.flatMap((port) => {
    const { hole, out } = port;
    if (!hole) return [];
    const thick = Math.abs(dot(out, add(part.box.to, part.box.from, -1)));
    return port.spots.flatMap((spot) => {
      const piece = (deep: number, radius: number): Bore => ({ port, hole, from: spot, to: add(spot, out, -deep), radius });
      return [piece(hole.depth ?? thick, (hole.outer + (hole.long ?? 0)) / 2), ...(hole.head ? [piece(hole.head.depth, hole.head.d / 2)] : [])];
    });
  });

/** How near two straight pieces come: the axes of two holes. */
function between(a: Bore, b: Bore): number {
  let best = Infinity;
  // Holes stand along the axes of the part, so the nearest places are found on a fine walk.
  for (let i = 0; i <= 24; i++) {
    const p = add(a.from, add(a.to, a.from, -1), i / 24);
    const way = add(b.to, b.from, -1);
    const t = Math.max(0, Math.min(1, dot(add(p, b.from, -1), way) / dot(way, way)));
    best = Math.min(best, Math.hypot(...add(p, add(b.from, way, t), -1)));
  }
  return best;
}

/** Holes of a part that run into each other or break out of its side. Two that share an axis are one stepped hole. */
function holesOf(part: Part): Problem[] {
  const bores = boresOf(part);
  const problems: Problem[] = [];
  const told = new Set<string>();
  const say = (key: string, text: string) => {
    if (told.has(key)) return;
    told.add(key);
    problems.push({ about: part.id, text });
  };
  bores.forEach((a, i) => {
    for (const b of bores.slice(i + 1)) {
      const same = Math.abs(dot(a.port.out, b.port.out)) > 0.99;
      const off = add(b.from, a.from, -1);
      const aside = Math.hypot(...add(off, a.port.out, -dot(off, a.port.out)));
      if (same && aside < 0.05) continue;
      const wall = between(a, b) - a.radius - b.radius;
      if (wall < WALL) say([a.port.name, b.port.name].sort().join(), `the holes of ports "${a.port.name}" and "${b.port.name}" ${wall < 0 ? "run into each other" : `leave only ${wall.toFixed(1)} mm between them`}`);
    }
    const middle = add(a.from, add(a.to, a.from, -1), 0.5);
    for (const k of [0, 1, 2]) {
      if (Math.abs(a.port.out[k]!) > 0.5) continue;
      const edge = Math.min(middle[k]! - part.box.from[k]!, part.box.to[k]! - middle[k]!) - a.radius;
      if (edge < WALL) say(`${a.port.name} edge`, `the hole of port "${a.port.name}" ${edge < 0 ? "breaks out of the part's side" : `leaves only ${edge.toFixed(1)} mm to the part's side`}`);
    }
  });
  return problems;
}

/** How much must stay under the teeth of a gear, in modules. */
const RIM = 1.5;

/** Holes and bores that leave too little under a part's teeth, and blocks that stand over them. */
function underTeeth(part: Part): Problem[] {
  return part.features.flatMap((teeth): Problem[] => {
    if (teeth.kind !== "teeth" || teeth.form === "rack" || teeth.form === "nut") return [];
    const { at, axis, width, name } = teeth;
    const least = (teeth.module || teeth.ball) * (teeth.form === "gear" || teeth.form === "wheel" ? RIM : 0.5);
    const inZone = (low: number, high: number) => low < width - 0.01 && high > 0.01;
    const tell = (text: string) => ({ about: part.id, text: `teeth "${name}": ${text}` });
    const within = (what: string, spot: Vec, way: Vec, deep: number, d: number): Problem[] => {
      const arm = add(spot, at, -1);
      const [from, to] = [dot(arm, axis), dot(add(arm, way, deep), axis)].sort((a, b) => a - b) as [number, number];
      if (Math.abs(dot(way, axis)) < 0.99 || !inZone(from, to)) return [];
      const left = teeth.root / 2 - Math.hypot(...add(arm, axis, -dot(arm, axis))) - d / 2;
      return left < least ? [tell(`${what} leaves ${Math.max(0, left).toFixed(1)} mm under them, and ${least.toFixed(1)} mm or more is needed`)] : [];
    };
    return [
      ...part.ports.flatMap(({ name: port, hole, spots, out }) => (hole ? within(`the hole of port "${port}"`, spots[0]!, out.map((x) => -x) as Vec, hole.depth ?? 1e4, hole.outer) : [])),
      ...part.blocks.flatMap((block, k) => {
        if (block.shape === "round" && block.bore) return within(`the bore of block ${k + 1}`, block.at, block.axis, block.length, block.bore);
        const box = boxOfBlock(block);
        const ends = [dot(add(box.from, at, -1), axis), dot(add(box.to, at, -1), axis)].sort((a, b) => a - b) as [number, number];
        const wide = Math.max(...[0, 1, 2].filter((i) => Math.abs(axis[i]!) < 0.5).flatMap((i) => [Math.abs(box.from[i]! - at[i]!), Math.abs(box.to[i]! - at[i]!)]));
        return inZone(...ends) && wide > teeth.tip / 2 + 0.01 ? [tell(`block ${k + 1} stands over them. Let it end where the teeth start`)] : [];
      }),
    ];
  });
}

/** What a program can see on a placed plan without drawing it: screws, holes, and screws that tie a moving part down. */
export function planFaults(machine: Resolved): Problem[] {
  const copies = new Map(machine.parts.flatMap((part) => part.copies.map((copy) => [copy.id, copy])));
  const mover = new Map(machine.joints.flatMap((joint) => joint.moves.map((copy) => [copy, joint.id])));
  const { ends, problems } = followScrews(machine);
  const tied = ends.flatMap(({ screw, into }): Problem[] => {
    const on = copies.get(screw)?.on;
    if (!into || !on || mover.get(on) === mover.get(into)) return [];
    return [{ about: screw, text: `it ties "${on}", which ${mover.has(on) ? `moves with ${mover.get(on)}` : "stands still"}, to "${into}", which ${mover.has(into) ? `moves with ${mover.get(into)}` : "stands still"}` }];
  });
  return [...problems, ...tied, ...slotFaults(machine), ...machine.parts.filter((part) => part.kind === "made").flatMap((part) => [...holesOf(part), ...underTeeth(part)])];
}
