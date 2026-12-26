import type { Group } from "@kinemate/schema";
import { after, jointMove, type Move, movedPoint, shift, STILL, turnAbout } from "@kinemate/schema/moves";
import type { Point } from "./part-tree.ts";
import { known } from "./test-cell.ts";
import { block, listOf, type Placed } from "./test-parts.ts";

// Hundreds of small units made by chance, each with one slide or turn, its own parts, what holds it and
// what only rides on it. Then a designer does something to the unit, and because the test does it, it
// knows where the motion must be afterwards. Whatever `keepWork` can't tell, it must ask, with the right
// answer among the ones it offers.

type Role = "own" | "holds" | "rides";
type Piece = Pick<Placed, "path" | "shape" | "at"> & { role: Role };
export type Unit = { pieces: Piece[]; group: Extract<Group, { kind: "slide" | "turn" }>; bare: boolean };

/** The same row of random numbers in every run. */
function dice(seed: number) {
  let state = seed;
  const roll = () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
  const between = (low: number, high: number) => low + Math.floor(roll() * (high - low + 1));
  return { between, chance: (share: number) => roll() < share, one: <T>(of: readonly T[]) => of[between(0, of.length - 1)]! };
}
type Dice = ReturnType<typeof dice>;

/** A slide along X on a rail, a lift along a column, or an arm that turns on one. `bare` ones have only blocks that look the same from every side. */
function unitOf(roll: Dice): Unit {
  const { between, chance, one } = roll;
  const [kind, bare, flat] = [one(["slide", "lift", "arm"] as const), chance(0.4), chance(0.3)];
  const pieces: Piece[] = [];
  const add = (role: Role, name: string, sides: Point, at: Point) => {
    const lean: Point = bare || chance(0.5) ? [0, 0, 0] : [between(-4, 4), between(-4, 4), between(-3, 3)];
    const folder = flat ? "Cell" : role === "own" ? "Cell/Unit (SUB):1/Mover (SUB):1" : "Cell/Unit (SUB):1";
    pieces.push({ role, path: `${folder}/${name}:${1 + pieces.filter(({ path }) => path.startsWith(`${folder}/${name}:`)).length}`, shape: block(sides, { name, lean }), at });
  };
  const travel = kind === "arm" ? one([90, 180, 270, 360]) : between(5, 80) * 10;
  const modelledAt = one([0, 0, travel, travel / 2]);
  const [more, others, riders] = [between(0, 5), between(0, 5), one([0, 0, 0, 1, 2])];
  const spin = <T>(count: number, make: (at: number) => T) => Array.from({ length: count }, (_, at) => make(at));

  if (kind === "arm") {
    add("holds", "Column", [100, 100, 600], [0, 0, 300]);
    add("own", "Beam", [400, 40, 44], [180, 0, 622]);
    const plane = chance(0.5);
    spin(more, (at) => (plane ? add("own", "Arm Screw", [12, 12, 20], [350, at * 15 - 30, 654]) : add("own", `Tool ${"ABCDE"[at]}`, [30 + at * 6, 50, 24 + at * 4], [100 + at * 55, one([0, 25, -25]), 656 + at * 2])));
    spin(others, (at) => add("holds", `Column Box ${"ABCDE"[at]}`, [40 + at * 6, 50, 60 + at * 8], [one([60, -60, 0]), one([60, -60]), 80 + at * 90]));
    spin(riders, (at) => add("rides", `Hose ${"AB"[at]}`, [30, 30 + at * 4, 30], [250 + at * 50, 0, 595]));
  } else {
    // Along the slide's own way, then across it. A lift is the same, stood up.
    const place = (along: number, side: number, off: number): Point => (kind === "slide" ? [along, side, off] : [off, side, along + 600]);
    const start = -travel / 2 + modelledAt;
    const face = chance(0.5);
    add("holds", "Rail", place(travel + 200, 60, 40), [0, 0, 0]);
    pieces[0]!.at = place(one([0, 0, 40]), 0, 0);
    if (kind === "lift") pieces[0]!.shape = block([40, 60, travel + 200], { name: "Rail", lean: pieces[0]!.shape.lean });
    const sides = (along: number, side: number, off: number): Point => (kind === "slide" ? [along, side, off] : [off, side, along]);
    add("own", "Carriage", sides(80, 70, 20), place(start, 0, 30));
    // A face plate stands ahead of the carriage, with its screws in one plane.
    if (more > 0) spin(more, (at) => (face ? add("own", "Face Screw", sides(16, 12, 12), place(start + one([0, 0, 60]) * 0 + 60, at * 13 - 26, 50)) : add("own", `Tool ${"ABCDE"[at]}`, sides(24 + at * 4, 30, 20 + at * 2), place(start + one([0, 30, -30, 70]), one([0, 20, -20]), 52 + at * 3))));
    spin(others, (at) => add("holds", `Rail Box ${"ABCDE"[at]}`, sides(50 + at * 6, 40, 44 + at * 6), place(one([-1, 1, 0]) * (travel / 2 + 60), one([40, -40, 0]), -50 - at * 2)));
    spin(riders, (at) => add("rides", `Cover ${"AB"[at]}`, sides(30, 24 + at * 4, 20), place(start - 20 + at * 40, 0, 50)));
  }
  const own = pieces.flatMap(({ role, path }) => (role === "own" ? [path] : []));
  const parts = flat ? own : ["Cell/Unit (SUB):1/Mover (SUB):1"];
  const mover = { ...known, id: "m", name: "Mover", parts, travel, modelledAt };
  return { pieces, bare, group: kind === "arm" ? { ...mover, kind: "turn", axis: [0, 0, 1], origin: [0, 0, 600] } : { ...mover, kind: "slide", axis: kind === "slide" ? [1, 0, 0] : [0, 0, 1] } };
}

/** What a designer did to the unit: it went `by`, after a half turn or a mirror if any, and the thing that moves is drawn `along` further. */
export type Done = { how: keyof typeof TURNS | "mirror x" | "mirror y"; by: Point; along: number };
const TURNS = { still: 0, "quarter turn": 90, "half turn": 180, "three quarters": 270 };
const MIRRORS = { "mirror x": [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], "mirror y": [1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1, 0] } as const;
export const wentBy = ({ how, by }: Done): Move => after(shift(by), how in TURNS ? turnAbout([0, 0, 1], [0, 0, 0], TURNS[how as keyof typeof TURNS]) : MIRRORS[how as keyof typeof MIRRORS]);

/** The parts of the unit as the designer left them. */
export function redrawn({ pieces, group }: Unit, done: Done): Placed[] {
  const frame = wentBy(done);
  const along = jointMove({ ...group, modelledAt: 0 } as typeof group, done.along);
  return pieces.map(({ path, shape, at, role }) => {
    const mirror = done.how === "mirror x" ? [-1, 1, 1] : done.how === "mirror y" ? [1, -1, 1] : undefined;
    const angle = role !== "holds" && group.kind === "turn" ? done.along : 0;
    // A mirrored block that leans has another shape. A plain one is the same block.
    const leans = shape.lean.some((value) => value !== 0);
    return {
      path,
      shape: mirror && leans ? { ...shape, lean: shape.lean.map((value, axis) => value * mirror[axis]! + 0) as Point } : shape,
      at: movedPoint(role === "holds" ? frame : after(frame, along), at) as Point,
      turn: (mirror ? 0 : TURNS[done.how as keyof typeof TURNS]) + (mirror ? -angle : angle),
    };
  });
}

const post = block([40, 40, 900], { name: "Post" });
export const machine: Placed[] = [
  { path: "Cell/Base Plate:1", shape: block([6000, 5000, 20], { name: "Base Plate" }), at: [0, 0, -400] },
  ...Array.from({ length: 12 }, (_, at): Placed => ({ path: `Cell/Fence (SUB):1/Post:${at + 1}`, shape: post, at: [at * 450 - 2600, at % 3 === 0 ? 2300 : -2400, 60] })),
  ...[0, 1, 2, 3, 4, 5].map((at): Placed => ({ path: `Cell/Cabinet (SUB):1/Module ${at}:1`, shape: block([50, 60 + at * 10, 90], { name: `Module ${at}`, lean: [at, 2, 1] }), at: [-2500 + at * 200, -2200, 400] })),
];

/** The rest of the machine in the newer file: a designer often changes something else as well. */
function elsewhereChanged({ one, between }: Dice): Placed[] {
  const what = one(["nothing", "nothing", "moved", "one moved", "turned", "mirrored", "one gone"] as const);
  const [by, which] = [[between(-9, 9) * 20, between(1, 9) * 20, 0] as Point, between(0, 5)];
  const cabinet = machine.filter(({ path }) => path.includes("Cabinet"));
  return machine.flatMap((part) => {
    const [x, y, z] = part.at;
    if (what === "nothing" || !cabinet.includes(part) || (what.startsWith("one") && part !== cabinet[which])) return [part];
    if (what === "one gone") return [];
    if (what === "turned") return [{ ...part, at: [y + 200, -x - 4000, z], turn: -90 }];
    if (what === "mirrored") return [{ ...part, at: [-x, y, z] }];
    return [{ ...part, at: [x + by[0], y + by[1], z] }];
  });
}

/** Every unit after each thing a designer does, with the rest of the machine as it is then. */
export function* cases(seeds: Iterable<number>) {
  for (const seed of seeds) {
    const roll = dice(seed);
    const unit = unitOf(roll);
    const { group: { travel, modelledAt, kind } } = unit;
    const by: Point = roll.one([[0, 0, 0], [0, 0, 0], [30, 0, 0], [0, 40, 0], [120, -70, 0]]);
    const elsewhere = (kind === "turn" ? [0, 30, 90, 180, travel] : [0, travel, travel / 2, 10, travel - 20]).filter((at) => at >= 0 && at <= travel && Math.abs(at - modelledAt) >= 5 && at - modelledAt !== 360 && at - modelledAt !== -360);
    const along = elsewhere.length > 0 ? roll.one(elsewhere) - modelledAt : 0;
    const rest = elsewhereChanged(roll);
    for (const how of ["still", "half turn", "quarter turn", "mirror x", "mirror y"] as const) for (const further of along === 0 ? [0] : [0, along]) yield { seed, unit, rest, done: { how, by, along: further } satisfies Done };
  }
}
export const told = ({ seed, unit, done }: { seed: number; unit: Unit; done: Done }) => `${seed} ${unit.group.kind} ${unit.bare ? "bare" : "leaning"} travel ${unit.group.travel} from ${unit.group.modelledAt}: ${done.how}, by ${done.by.join(" ")}, along ${done.along}, ${(["own", "holds", "rides"] as const).map((role) => `${unit.pieces.filter((piece) => piece.role === role).length} ${role}`).join(" ")}`;

/**
 * Whether something simpler draws the same file, or as good as: fewer things done to the unit, where every
 * part that is drawn otherwise is one more thing done. Then nobody can know. It tries them all.
 */
export function hasSimpler(unit: Unit, done: Done): boolean {
  const looks = (placed: Placed[]) => {
    const { parts } = listOf(placed);
    return parts.map(({ box, center }, at) => [placed[at]!.path.replace(/:\d+$/, ""), ...[...box.flat(), ...center].map((value) => Math.round(value * 2) / 2 + 0)].join(" ")).sort();
  };
  const now = redrawn(unit, done);
  const is = new Set(looks(now));
  const [holds, own] = [unit.pieces.findIndex(({ role }) => role === "holds"), unit.pieces.findIndex(({ role }) => role === "own")];
  const count = ({ how, along }: Done) => (how === "still" ? 0 : 1) + (along === 0 ? 0 : 1);
  const others = (["still", "quarter turn", "half turn", "three quarters", "mirror x", "mirror y"] as const).flatMap((how) => {
    const frame = wentBy({ how, by: [0, 0, 0], along: 0 });
    const from = movedPoint(frame, unit.pieces[holds]!.at);
    const by = now[holds]!.at.map((value, axis) => value - from[axis]!) as Point;
    const axis = unit.group.axis.findIndex((value) => value !== 0);
    const along = how !== "still" ? [0] : unit.group.kind === "slide" ? [0, now[own]!.at[axis]! - by[axis]! - unit.pieces[own]!.at[axis]!] : Array.from({ length: 48 }, (_, at) => at * 15 - 360);
    return along.map((further): Done => ({ how, by, along: further }));
  });
  return others.some((other) => count(other) + looks(redrawn(unit, other)).filter((look) => !is.has(look)).length < count(done));
}
