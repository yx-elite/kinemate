import { G, gainAt, mostOf } from "./effort.ts";
import { massesOf, movesFor, ownJoint, spotsAt, type Weighed } from "./loads.ts";
import { add, cross, direction, dot, type Matrix, point, type Vec } from "./matrix.ts";
import type { Part, Resolved } from "./resolve.ts";
import { LOAD_AT } from "./stock-guided.ts";
import type { Sum } from "./sums.ts";

// What hangs on a drive that carries its load itself, against what its maker's sheet allows: the guide of a guided cylinder, and the
// flange of a rotary drive. Only weight and the start of their own moves are in it. A blow, or a push from beside, is not.

/** How many moments of the cycle are looked at. */
const LOOKS = 48;
/** A small way of a joint, in mm or degrees. */
const LITTLE = 0.1;
const num = (part: Part, name: string) => Number(part.stock!.sizes[name]);
const short = (value: number) => Number(value.toPrecision(3));

/** What goes along with a joint at a moment, but for the drive's own part: every mass where it is then, and how far it `goes` for each mm or degree. */
function carriedBy(machine: Resolved, masses: Weighed, joint: string, own: Part, seconds: number): { kg: number; at: Vec; goes: number }[] {
  const { moved } = spotsAt(machine, masses, seconds);
  const [was, next] = [moved(joint, 0).spots, moved(joint, LITTLE).spots];
  return masses.flatMap(({ kg, copy }, k) => {
    const goes = Math.hypot(...add(next[k]!, was[k]!, -1)) / LITTLE;
    return copy.split("#")[0] !== own.id && goes > 1e-3 ? [{ kg, at: was[k]!, goes }] : [];
  });
}

/** How much of what its guide may carry a guided cylinder's load takes, at the worst moment. The three ways add up, as the sheet adds them. */
function guideSum(machine: Resolved, masses: Weighed, plate: Part): Sum[] {
  const own = ownJoint(machine, plate, "slide");
  if (!own) return [];
  const [force, turning, tilting, stroke, n] = [num(plate, "guideForce"), num(plate, "guideTorque"), num(plate, "guideBend"), num(plate, "stroke"), plate.copies.length];
  const end = Math.max(0, ...machine.steps.map((step) => step.start + step.time));
  let worst = { part: 0, side: 0, may: force, tilt: 0, turn: 0 };
  for (let k = 0; k <= LOOKS; k++) {
    const seconds = (end * k) / LOOKS;
    const load = carriedBy(machine, masses, own.id, plate, seconds);
    const kg = load.reduce((sum, one) => sum + one.kg, 0) / n;
    if (kg === 0) continue;
    const middle = load.reduce<Vec>((sum, one) => add(sum, one.at, one.kg / kg / n), [0, 0, 0]);
    const { now } = spotsAt(machine, [], seconds);
    const placeOf = (copy: Part["copies"][number]) => (now[copy.id] ?? copy.place) as Matrix;
    const way = direction(placeOf(plate.copies[0]!), [0, 0, 1]);
    // The middle of the plate's front. Two of them side by side carry half each.
    const face = plate.copies.reduce<Vec>((sum, copy) => add(sum, point(placeOf(copy), [0, 0, num(plate, "to")]), 1 / n), [0, 0, 0]);
    const arm = add(middle, face, -1);
    const before = dot(arm, way);
    const beside = add(arm, way, -before);
    const step = machine.steps.find((one) => one.joint === own.id && seconds >= one.start && seconds <= one.start + one.time);
    const start = step ? Math.abs(gainAt(Math.min(0.99, Math.max(0.01, (seconds - step.start) / step.time)), own.to - own.from, step.time)) / 1000 : 0;
    const down: Vec = [0, 0, -kg * G];
    const along = Math.abs(dot(down, way)) + kg * start;
    const across = add(down, way, -dot(down, way));
    const side = Math.hypot(...across);
    // The sheet gives the force at one place before the plate. Farther out the same force bends the rods more, by its arm from the body.
    const may = before > LOAD_AT ? (force * (LOAD_AT + stroke)) / (before + stroke) : force;
    const tilt = (along * Math.hypot(...beside)) / 1000;
    const turn = Math.abs(dot(cross(beside, across), way)) / 1000;
    const part = side / may + tilt / tilting + turn / turning;
    if (part > worst.part) worst = { part, side, may, tilt, turn };
  }
  return [
    {
      ...{ id: `guide_${plate.id}`, name: `${own.name}: load on the guide of its cylinder ${num(plate, "bore")}`, formula: "F / F max + M / M max + T / T max", value: Math.round(worst.part * 100), unit: "%", must: "at most 100", ok: worst.part <= 1 },
      why: `Side force ${short(worst.side)} of ${short(worst.may)} N, tilting ${short(worst.tilt)} of ${short(tilting)} Nm, turning ${short(worst.turn)} of ${short(turning)} Nm, as the maker's sheet allows. Weight and its own start only: add a blow or a push from beside yourself`,
    },
  ];
}

/** The torque a rotary drive needs, and how heavy what it turns is to stop. */
function turnSums(machine: Resolved, masses: Weighed, flange: Part): Sum[] {
  const own = ownJoint(machine, flange, "turn");
  const nm = num(flange, "torque");
  if (!own || !flange.stock!.sizes.inertia) return [];
  const moves = movesFor(machine, masses, own.id, () => 0);
  if (moves.length === 0) return [];
  const need = mostOf(moves, masses.map(({ kg }) => kg), true);
  // A point goes by its distance from the axis, whichever way that looks. kg·mm² to the sheet's kg·cm².
  const heavy = Math.max(...machine.steps.filter((step) => step.joint === own.id).map((step) => carriedBy(machine, masses, own.id, flange, step.start + step.time / 2).reduce((sum, { kg, goes }) => sum + kg * ((goes * 180) / Math.PI) ** 2, 0) / 100), 0);
  const limit = num(flange, "inertia");
  const size = num(flange, "size");
  return [
    { id: `torque_${flange.id}`, name: `${own.name}: torque of its drive ${size}`, formula: "T = J · α + weight, and half of what the drive gives", value: nm / 2, unit: "Nm", must: `at least ${short(need)}`, ok: nm / 2 >= need, why: `${nm} Nm at 6 bar. Above half of it the end position is no longer exact, says the sheet` },
    { id: `inertia_${flange.id}`, name: `${own.name}: what its drive ${size} must stop`, formula: "J = Σ m · r²", value: heavy, unit: "kg·cm²", must: `at most ${limit}`, ok: heavy <= limit, why: "From end to end, with the drive's own shock absorbers. A quick turn allows less: see the curves in the sheet" },
  ];
}

/** The loads on every guided cylinder and rotary drive that comes from a maker's sheet. */
export function driveLoads(machine: Resolved): Sum[] {
  const drives = machine.parts.filter(({ stock }) => stock?.item === "guided_cylinder_plate" || stock?.item === "rotary_drive_flange");
  if (drives.length === 0 || machine.steps.length === 0) return [];
  const masses = massesOf(machine);
  return drives.flatMap((part) => (part.stock!.item === "guided_cylinder_plate" ? guideSum(machine, masses, part) : turnSums(machine, masses, part)));
}
