import { BAR, cylinderOf, GOOD, RESERVE } from "./effort.ts";
import { massesOf, movesFor, ownJoint } from "./loads.ts";
import { dot } from "./matrix.ts";
import type { Resolved } from "./resolve.ts";
import type { Sum } from "./sums.ts";

const RODS = ["cylinder_rod", "compact_cylinder_rod", "guided_cylinder_plate"];

/** The force of every cylinder of the machine against all it moves, and its air. Worked out from the blocks, before a part is built. */
export function cylinderSums(machine: Resolved): Sum[] {
  const rods = machine.parts.filter((part) => RODS.includes(part.stock?.item ?? ""));
  if (rods.length === 0 || machine.steps.length === 0) return [];
  const masses = massesOf(machine);
  const kgs = masses.map(({ kg }) => kg);
  return rods.flatMap((rod): Sum[] => {
    const own = ownJoint(machine, rod, "slide");
    if (!own) return [];
    /** 1 when the joint goes the way the rod comes out. */
    const out = Math.sign(dot(own.axis, rod.copies[0]!.out)) || 1;
    const moves = movesFor(machine, masses, own.id, (value) => out * value);
    if (moves.length === 0) return [];
    const size = { bore: Number(rod.stock!.sizes.bore), rod: Number(rod.stock!.sizes.rod) };
    const { need, gives, enough, speed, air } = cylinderOf(moves, kgs, rod.copies.length, size);
    const about = { id: `cylinder_${rod.id}`, why: `${BAR} bar, ${Math.round(GOOD * 100)} % of its force left after friction, against the weight and the start of all it moves` };
    return [
      { ...about, name: `${own.name}: force of its cylinder ${size.bore}`, formula: `F = p · A · η, and ${RESERVE} times the load`, value: gives, unit: "N", must: `at least ${Math.ceil(RESERVE * need)}`, ok: enough },
      { ...about, id: `${about.id}_speed`, name: `${own.name}: speed of its cylinder`, formula: "v = stroke / time", value: speed, unit: "mm/s", must: null, ok: true, why: "On average over its stroke" },
      { ...about, id: `${about.id}_air`, name: `${own.name}: air for one cycle`, formula: `V = A · stroke · (p + 1)`, value: air, unit: "l", must: null, ok: true, why: "Normal litres, without the hoses" },
    ];
  });
}
