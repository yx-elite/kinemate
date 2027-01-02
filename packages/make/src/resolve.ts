import { type Aired, airThem, type AlsoBuy } from "./air.ts";
import type { AxisName, Expr, MakePlan, PlanBlock, PlanFeature, PlanChoice, PlanPart, PlanPort } from "@kinemate/schema";
import { workOut } from "./expr.ts";
import { fasten } from "./fasten.ts";
import { fitLimits, type Limits } from "./fits.ts";
import { add, back, cross, direction, dot, frame, type Matrix, moved, point, SAME, times, turned, type Vec } from "./matrix.ts";
import { densityIn } from "./materials.ts";
import { type Linked, loopsOf } from "./linked.ts";
import { type Tube, tubeOf } from "./steel.ts";
import { type Mesh, meshThem, type Teeth, teethOf } from "./teeth.ts";
import { type Head, headOf, isScrew } from "./stock-screws.ts";
import { type Edge, finishThem, type Seam } from "./seams.ts";
import { type Weldment, weldmentOf } from "./weldment.ts";
import type { AirPorts } from "./stock-shapes.ts";
import type { Fitting, FittingForm } from "./stock-air.ts";
import { stockPart, type SizedBy, type StockSizes, threadOf } from "./stock.ts";

// A plan with every sum worked out and every part in its place: what the drawings, the 3D blocks, the checks and the
// Python side read. Plain data, so it goes to the other side as JSON.

/** `tube`: it is a steel tube one buys. A box is hollow along its `axis` then, with round corners, and `wide` is the way of its side `b`. */
type OfTube = { name?: string; tube?: Tube & { axis: Vec; wide: Vec } };
export type Block = ({ shape: "box"; from: Vec; to: Vec } & OfTube) | ({ shape: "round"; at: Vec; axis: Vec; length: number; d: number; bore: number } & OfTube);
export type Box = { from: Vec; to: Vec };
/** A hole as it is drilled. `thread` keeps its name, and `d` is then its tapping drill. `depth` null goes right through. */
export type Hole = { d: number; thread: string | null; outer: number; depth: number | null; /** `angle`: a sink for a countersunk head, `depth` down to the hole. Without it a counterbore. */ head: { d: number; depth: number; angle?: 90 } | null; /** A slot: this much longer than wide, along the port's `along`. */ long?: number };
/** What a made part has beyond blocks and holes, in numbers. */
export type Feature =
  | { kind: "pocket"; name: string; from: Vec; to: Vec; opens: Vec; r: number; /** Where the cutter goes on into a corner, so that a square part fits in: the middles of its bores. */ relief?: Vec[] }
  | { kind: "wedge"; name: string; corner: Vec; legs: [Vec, Vec]; thick: number }
  | { kind: "corners"; axis: "x" | "y" | "z"; r: number; n: number | null }
  | { kind: "chamfer"; axis: "x" | "y" | "z"; width: number }
  /** How the program breaks the outer edges: all but the `sharp` ones, which lie in a joint, and those with a groove of their own. */
  | { kind: "edges"; style: "chamfer" | "round"; width: number; sharp: Edge[]; grooves: { line: Edge; width: number }[] }
  | { kind: "clear"; name: string; from: Vec; to: Vec; why: string }
  | Teeth;
export type Port = {
  name: string;
  at: Vec;
  out: Vec;
  along: Vec;
  spots: Vec[];
  /** How the spots are laid out, for the drawing: a bolt circle is said as a circle. */
  pattern: { kind: "circle"; n: number; d: number } | { kind: "grid"; n: [number, number]; pitch: [number, number] } | null;
  hole: Hole | null;
  fit: ({ d: number; zone: string; why: string } & Limits) | null;
  datum: PlanPort["datum"] | null;
  controls: NonNullable<PlanPort["controls"]>;
  ra: PlanPort["ra"] | null;
};
/** One copy of a part in the machine. `on` is the copy it sits on, with its own `port`, `out` the way that one faces there, and `joint` the joint that moves it against it. */
export type Copy = { id: string; part: string; place: Matrix; on: string | null; port: string; out: Vec; joint: string | null };
export type Part = Pick<PlanPart, "id" | "name" | "kind" | "does" | "colour" | "source"> & {
  origin: NonNullable<PlanPart["origin"]>;
  how: PlanPart["how"] | null;
  /** What it is welded together from. Null for a part of one piece. */
  weldment: Weldment | null;
  material: string | null;
  build: string | null;
  mass: number | null;
  /** kg/dm³ of its material. Null for a material nobody here knows. */
  density: number | null;
  blocks: Block[];
  features: Feature[];
  box: Box;
  ports: Port[];
  /** Where a drive takes its air. */
  air: AirPorts | null;
  stock: { item: string; sizes: StockSizes; source: string; maker: string | null; by: SizedBy } | null;
  /** The plan's sizes this part's shape is made from, worked-out ones taken apart: a change of any other leaves it as it is. */
  uses: string[];
  copies: Copy[];
};
export type Joint = Linked & { name: string; moves: string[]; drive: string };
export type Step = { id: string; joint: string; to: number; time: number; start: number; after: string | null; with: string | null; wait: number; why: string };
/** From `start` on, the copies `things` go along with the copy `by`, whatever had them before. */
export type Hold = { id: string; things: string[]; by: string; time: number; start: number; after: string | null; with: string | null; wait: number; why: string };
export type Resolved = {
  name: string;
  purpose: string;
  sizes: Record<string, number>;
  parts: Part[];
  /** What a program put in for each entry of `screws`, in words. */
  /** What each entry of `screws` brought: in words, its kind of head, the part that is its screw, and the names of the two it joins. */
  fastened: { id: string; text: string; head: Head | null; part: string; joins: [string, string] }[];
  joints: Joint[];
  steps: Step[];
  /** Who takes what in the cycle, the first one first. Until then a part goes along with what it sits on. */
  holds: Hold[];
  /** Which copies have their teeth in each other, and what is wrong with them. */
  meshes: Mesh[];
  unmeshed: Problem[];
  /** Where two outer faces end at a joint, side by side, and what is wrong with how they run on. */
  seams: Seam[];
  uneven: Problem[];
  choices: Choice[];
  /** The fittings in the air connections of its drives, what is wrong with them, and what it needs beside them that isn't drawn. */
  aired: Aired[];
  unaired: Problem[];
  alsoBuy: AlsoBuy[];
  /** How long the cycle takes, in seconds. */
  seconds: number;
  tolerances: string;
};
/** Something usual that the plan leaves on purpose. No `parts`: in the whole machine. */
export type Choice = { rule: PlanChoice["rule"]; parts: string[]; size: number | null; why: string } & Pick<PlanChoice, "use" | "port">;
/** What is wrong with a plan, in words Kinora can act on, and what it is about. */
export type Problem = { about: string; text: string; /** What it is usual to do here, when it may be left with a reason: the rule, and the parts it is about. */ may?: { rule: PlanChoice["rule"]; parts: string[] }; /** What it needs isn't there. While the plan grows, that is no fault yet. */ open?: true };
/** Something the plan names isn't there. */
export class Missing extends Error {}

export const AXIS: Record<AxisName, Vec> = { "+x": [1, 0, 0], "-x": [-1, 0, 0], "+y": [0, 1, 0], "-y": [0, -1, 0], "+z": [0, 0, 1], "-z": [0, 0, -1] };
/** Turns a face to face: x stays, z looks back. */
const FACING: Matrix = [1, 0, 0, 0, 0, -1, 0, 0, 0, 0, -1, 0];

/** The value of every size, worked-out ones too, and a reader that hears which were used. */
export function sizesOf(plan: Pick<MakePlan, "sizes" | "derived">) {
  const given = new Map(plan.sizes.map((size) => [size.name, size.value]));
  const sums = new Map(plan.derived.map((size) => [size.name, size.is]));
  const done = new Map<string, number>(given);
  const busy = new Set<string>();
  const valueOf = (name: string): number => {
    const known = done.get(name);
    if (known !== undefined) return known;
    const sum = sums.get(name);
    if (sum === undefined) throw new Missing(`there is no size "${name}"`);
    if (busy.has(name)) throw new Error(`the size "${name}" is worked out from itself`);
    busy.add(name);
    const value = workOut(sum, valueOf);
    done.set(name, value);
    return value;
  };
  /** The sizes the engineer can change that `name` comes from. */
  const rootsOf = (name: string, found = new Set<string>()): Set<string> => {
    if (given.has(name)) return found.add(name);
    const sum = sums.get(name);
    if (sum !== undefined) workOut(sum, (inner) => (rootsOf(inner, found), valueOf(inner)));
    return found;
  };
  return {
    value: (expr: Expr, used?: Set<string>) => workOut(expr, (name) => (used?.add(name), valueOf(name))),
    roots: (names: Iterable<string>) => [...new Set([...names].flatMap((name) => [...rootsOf(name)]))].sort(),
    all: () => Object.fromEntries([...given.keys(), ...sums.keys()].map((name) => [name, valueOf(name)])),
  };
}
type Sizes = ReturnType<typeof sizesOf>;
type Work = (expr: Expr) => number;

const pointOf = (at: readonly [Expr, Expr, Expr], n: Work): Vec => [n(at[0]), n(at[1]), n(at[2])];

function blockOf(block: PlanBlock, n: Work): Block {
  if (block.shape === "box") {
    const [a, b] = [pointOf(block.from, n), pointOf(block.to, n)];
    const made: Block = { shape: "box", from: a.map((x, i) => Math.min(x, b[i]!)) as Vec, to: a.map((x, i) => Math.max(x, b[i]!)) as Vec, ...(block.name && { name: block.name }) };
    if (made.to.some((x, i) => x - made.from[i]! < 0.05)) throw new Error("a box block has no thickness");
    return made;
  }
  if (block.shape === "tube") return tubeBlock(block, n);
  const made: Block = { shape: "round", at: pointOf(block.at, n), axis: AXIS[block.axis], length: n(block.length), d: n(block.d), bore: block.bore === undefined ? 0 : n(block.bore), ...(block.name && { name: block.name }) };
  if (made.length <= 0 || made.d <= 0 || made.bore < 0 || made.bore >= made.d) throw new Error("a round block needs a length, and a diameter bigger than its bore");
  return made;
}

function tubeBlock(block: Extract<PlanBlock, { shape: "tube" }>, n: Work): Block {
  const [at, axis, length, t] = [pointOf(block.at, n), AXIS[block.axis], n(block.length), n(block.t)];
  if ((block.b === undefined) === (block.d === undefined)) throw new Error("a tube has `b`, or `d` when it is round");
  const b = n(block.b ?? block.d!);
  const h = block.h === undefined ? b : n(block.h);
  if (length <= 0 || t <= 0 || 2 * t >= Math.min(b, h)) throw new Error("a tube needs a length, and a wall thinner than half its side");
  const wide = AXIS[block.wide ?? (block.axis.endsWith("x") ? "+y" : "+x")];
  if (Math.abs(dot(wide, axis)) > 0.1) throw new Error("`wide` of a tube must be square to its `axis`");
  const named = { ...(block.name && { name: block.name }), tube: { ...tubeOf(b, h, t, block.d !== undefined), axis, wide } };
  if (block.d !== undefined) return { shape: "round", at, axis, length, d: b, bore: b - 2 * t, ...named };
  if (named.tube.ri + t > Math.min(b, h) / 2 + 1e-9) throw new Error(`a tube of ${b} x ${h} can't have a wall of ${t}: its round corners find no room`);
  const half = [0, 1, 2].map((k) => (Math.abs(axis[k]!) > 0.5 ? 0 : Math.abs(wide[k]!) > 0.5 ? b / 2 : h / 2));
  const far = add(at, axis, length);
  return { shape: "box", from: at.map((x, k) => Math.min(x, far[k]!) - half[k]!) as Vec, to: at.map((x, k) => Math.max(x, far[k]!) + half[k]!) as Vec, ...named };
}

function featureOf(feature: Exclude<PlanFeature, { kind: "teeth" }>, n: Work): Feature {
  if (feature.kind === "corners") return { ...feature, r: over0(n(feature.r), "r"), n: feature.n ?? null };
  if (feature.kind === "chamfer") return { ...feature, width: over0(n(feature.width), "width") };
  if (feature.kind === "wedge") {
    const [a, b] = feature.legs;
    if (Math.abs(dot(AXIS[a.way], AXIS[b.way])) > 0.1) throw new Error("its two legs must be square to each other");
    const leg = ({ way, length }: typeof a) => AXIS[way].map((x) => x * over0(n(length), "length")) as Vec;
    return { kind: "wedge", name: feature.name, corner: pointOf(feature.corner, n), legs: [leg(a), leg(b)], thick: over0(n(feature.thick), "thick") };
  }
  const { from, to } = blockOf({ shape: "box", from: feature.from, to: feature.to }, n) as Extract<Block, { shape: "box" }>;
  if (feature.kind === "clear") return { ...feature, from, to };
  const opens = AXIS[feature.opens];
  const r = feature.r === undefined ? 0 : n(feature.r);
  const narrow = Math.min(...[0, 1, 2].filter((k) => Math.abs(opens[k]!) < 0.5).map((k) => to[k]! - from[k]!));
  if (r < 0 || r > narrow / 2 + 1e-6) throw new Error(`its corner radius ${r} must be at most half its width of ${narrow}`);
  return { kind: "pocket", name: feature.name, from, to, opens, r };
}
function over0(value: number, what: string): number {
  if (value <= 0) throw new Error(`its ${what} must be over 0`);
  return value;
}

/** The upright box round a block, in the same frame. */
export function boxOfBlock(block: Block): Box {
  if (block.shape === "box") return { from: block.from, to: block.to };
  const far = add(block.at, block.axis, block.length);
  const half = block.axis.map((x) => (Math.abs(x) > 0.5 ? 0 : block.d / 2));
  return { from: block.at.map((x, i) => Math.min(x, far[i]!) - half[i]!) as Vec, to: block.at.map((x, i) => Math.max(x, far[i]!) + half[i]!) as Vec };
}
export const boxOfBoxes = (boxes: readonly Box[]): Box => ({
  from: [0, 1, 2].map((i) => Math.min(...boxes.map((box) => box.from[i]!))) as Vec,
  to: [0, 1, 2].map((i) => Math.max(...boxes.map((box) => box.to[i]!))) as Vec,
});
/** How much of a box stands in another one as big: 0 to 1. */
const shared = (a: Box, b: Box) => [0, 1, 2].reduce((part, i) => (part * Math.max(0, Math.min(a.to[i]!, b.to[i]!) - Math.max(a.from[i]!, b.from[i]!))) / (a.to[i]! - a.from[i]!), 1);
/** Two copies of a part that share more of their boxes than this stand in the same place by mistake. */
const SAME_PLACE = 0.5;
/** `box` moved to another place, upright again. */
export const placedBox = (box: Box, place: Matrix): Box => {
  const corners = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => point(place, [k & 1 ? box.to[0] : box.from[0], k & 2 ? box.to[1] : box.from[1], k & 4 ? box.to[2] : box.from[2]]));
  return boxOfBoxes(corners.map((corner) => ({ from: corner, to: corner })));
};

function holeOf(hole: NonNullable<PlanPort["hole"]>, n: Work): Hole {
  const thread = hole.thread ? threadOf(hole.thread) : null;
  if (!thread && hole.d === undefined) throw new Error("a hole needs a diameter `d` or a `thread`");
  const d = thread ? thread.drill : n(hole.d!);
  const head = hole.head ? { d: n(hole.head.d), depth: n(hole.head.depth) } : null;
  if (d <= 0 || (head && (head.d <= d || head.depth <= 0))) throw new Error("a hole needs a diameter over 0, and a counterbore bigger than it");
  return { d, thread: hole.thread ?? null, outer: thread ? thread.d : d, depth: hole.depth === undefined ? null : n(hole.depth), head };
}

function portOf(port: PlanPort, n: Work): Port {
  const out = AXIS[port.out];
  const along = AXIS[port.along ?? (port.out.endsWith("x") ? "+y" : "+x")];
  if (Math.abs(dot(out, along)) > 0.1) throw new Error("`along` must be square to `out`");
  const at = pointOf(port.at, n);
  const across = cross(out, along);
  const spot = (u: number, v: number) => add(add(at, along, u), across, v);
  let spots = [at];
  let pattern: Port["pattern"] = null;
  if (port.circle) {
    const { n: count, d, from = 0 } = port.circle;
    const radius = n(d) / 2;
    const first = n(from);
    spots = Array.from({ length: count }, (_, k) => ((first + (k * 360) / count) * Math.PI) / 180).map((angle) => spot(radius * Math.cos(angle), radius * Math.sin(angle)));
    pattern = { kind: "circle", n: count, d: n(d) };
  } else if (port.grid) {
    const [nu, nv] = port.grid.n;
    const [pu, pv] = [n(port.grid.pitch[0]), n(port.grid.pitch[1])];
    spots = Array.from({ length: nu * nv }, (_, k) => spot(((k % nu) - (nu - 1) / 2) * pu, (Math.floor(k / nu) - (nv - 1) / 2) * pv));
    pattern = { kind: "grid", n: [nu, nv], pitch: [pu, pv] };
  } else if (port.spots?.length) spots = port.spots.map(([u, v]) => spot(n(u), n(v)));
  const fit = port.fit ? { d: n(port.fit.d), zone: port.fit.zone, why: port.fit.why } : null;
  return { name: port.name, at, out, along, spots, pattern, hole: port.hole ? holeOf(port.hole, n) : null, fit: fit && { ...fit, ...fitLimits(fit.d, fit.zone) }, datum: port.datum ?? null, controls: port.controls ?? [], ra: port.ra ?? null };
}

const wordsOf = (error: unknown) => (error instanceof Error ? error.message : String(error));
const problemOf = (about: string, error: unknown): Problem => ({ about, text: wordsOf(error), ...(error instanceof Missing && { open: true }) });
/** Does a piece of work, or writes down why it can't be done. */
export const attemptsInto =
  (problems: Problem[]) =>
  <T>(about: string, work: () => T): T | undefined => {
    try {
      return work();
    } catch (error) {
      problems.push(problemOf(about, error));
      return undefined;
    }
  };
/** `error` with where it happened in front, of the same kind. */
const within = (where: string, error: unknown) => new (error instanceof Missing ? Missing : Error)(`${where}: ${wordsOf(error)}`);

/** The teeth that "part.feature" names, as another part's depend on them: a worm for its wheel, a nut for its screw. */
function mateIn(parts: readonly PlanPart[], n: Work) {
  return (name: string): Teeth => {
    const [id, feature] = name.split(".");
    const part = parts.find((one) => one.id === id);
    const found = part?.stock ? stockPart(part.stock.item, chosenOf(part.stock.with, n)).thread : part?.features?.find((one) => one.kind === "teeth" && one.name === feature);
    if (!found) throw new Missing(`there are no teeth "${name}"`);
    return "pressure" in found ? found : teethOf(found as Extract<PlanFeature, { kind: "teeth" }>, n, (axis) => AXIS[axis], () => {
      throw new Error(`"${name}" names its own mate in \`meshes\`: only one of the two does`);
    }).teeth;
  };
}
const chosenOf = (chosen: NonNullable<PlanPart["stock"]>["with"], n: Work) =>
  Object.fromEntries(Object.entries(chosen).map(([key, value]) => [key, typeof value === "string" && isSum(value, n) ? n(value) : value]));

/** One part with its numbers, not placed yet. `all`: the plan's parts, for teeth that depend on those of another. */
export function partOf(plan: PlanPart, sizes: Sizes, all: readonly PlanPart[] = []): Part {
  const used = new Set<string>();
  const n: Work = (expr) => sizes.value(expr, used);
  let { blocks: rough = [], ports = [] } = plan;
  let stock: Part["stock"] = null;
  let name = plan.name;
  let thread: Teeth | undefined;
  let air: AirPorts | null = null;
  let material = plan.material ?? null;
  if (plan.kind === "bought") {
    if (!plan.stock) throw new Error("a bought part needs `stock`, from the list of standard parts");
    const found = stockPart(plan.stock.item, chosenOf(plan.stock.with, n));
    ({ blocks: rough, ports, name, thread } = found);
    material ??= found.material ?? null;
    air = found.air ?? null;
    stock = { item: plan.stock.item, sizes: found.sizes, source: found.source, maker: found.maker ?? null, by: found.by };
  } else if (plan.stock) throw new Error("only a bought part has `stock`");
  const at = <T, U>(list: readonly T[], what: (one: T, k: number) => string, make: (one: T) => U) =>
    list.map((one, k) => {
      try {
        return make(one);
      } catch (error) {
        throw within(what(one, k), error);
      }
    });
  const blocks = at(rough, (_, k) => `block ${k + 1}`, (block) => blockOf(block, n));
  const blanks: Block[] = [];
  const features = at(plan.features ?? [], (feature) => `feature "${"name" in feature ? feature.name : feature.kind}"`, (feature) => {
    if (feature.kind !== "teeth") return featureOf(feature, n);
    const { teeth, blank } = teethOf(feature, n, (axis) => AXIS[axis], mateIn(all, n));
    blanks.push(blank);
    return teeth;
  });
  if (thread) features.push(thread);
  blocks.push(...blanks);
  if (blocks.length === 0) throw new Error("it needs at least one block");
  const twice = ports.find((port, k) => ports.findIndex((other) => other.name === port.name) !== k);
  if (twice) throw new Error(`two ports are called "${twice.name}"`);
  const made = at(ports, (port) => `port "${port.name}"`, (port) => portOf(port, n));
  const mass = plan.mass === undefined ? null : n(plan.mass);
  // What the words for the builder name counts too: the part's code may read it.
  for (const word of plan.build?.match(/[a-z][a-z0-9_]*/g) ?? []) if (isSize(word, sizes)) used.add(word);
  // A tube with anything else on it is a welded part, said or not.
  const how = plan.how ?? (blocks.some(({ tube }) => tube) && blocks.length + features.filter(({ kind }) => kind === "wedge").length > 1 ? "welded" : null);
  const part: Part = { id: plan.id, name, kind: plan.kind, origin: plan.origin ?? "new", how, weldment: null, does: plan.does, colour: plan.colour, ...(plan.source && { source: plan.source }), material, build: plan.build ?? null, mass, density: densityIn({ material, colour: plan.colour, kind: plan.kind }), blocks, features, box: boxOfBoxes(blocks.map(boxOfBlock)), ports: made, air, stock, uses: [], copies: [] };
  if (plan.kind === "made" && how === "welded" && !plan.build) part.weldment = weldmentOf(part, plan.welds?.map(({ a, length, gap, of, sides, why }) => ({ of, sides, why, ...(a !== undefined && { a: over0(n(a), "a") }), ...(length !== undefined && { length: over0(n(length), "length") }), ...(gap !== undefined && { gap: over0(n(gap), "gap") }) })));
  for (const port of part.ports) if (part.weldment?.milled.includes(port.name)) port.ra ??= { um: 3.2, why: "Milled after welding" };
  return { ...part, uses: sizes.roots(used) };
}
function isSum(text: string, n: Work): boolean {
  try {
    n(text);
    return true;
  } catch {
    return false;
  }
}
const isSize = (name: string, sizes: Sizes) => isSum(name, sizes.value) && name !== "pi";

/** What the parts do that a program puts in. */
const HOLDS = "Holds two parts together.";
const NAMES = { socket_screw: HOLDS, button_screw: HOLDS, countersunk_screw: HOLDS, hexagon_screw: HOLDS, set_screw: "Presses on a shaft, so the two turn together.", washer: "Spreads the force of a head or a nut.", spring_washer: "Keeps a little force on a screw that settles.", hex_nut: "Holds a screw from behind.", flange_nut: "Holds a bolt from outside, its flange in place of a washer.", dowel_pin: "Keeps two parts in their place to each other.", locating_pin: "Keeps two parts in their place to each other.", slot_nut: "Holds a screw in the slot of a profile.", hammer_bolt: "Holds in the slot of a profile, its head turned under the lips.", gusset: "Joins two profiles at a right angle." };

const AIRS: Record<FittingForm, string> = { flow_control: "Lets the air out of its drive slowly, so that one sets its speed.", elbow: "Leads the air into its drive.", straight: "Leads the air into its drive.", plug: "Shuts an air connection nobody uses.", silencer: "Lets air out quietly and keeps dirt out." };

/** Every port's frame as the parts meet there: z out of the face, x along it. */
const frameAt = (port: Port, spot: Vec) => frame(spot, port.out, port.along);

/**
 * The plan worked out: every sum, every part in its place, every joint. What doesn't fit together comes back as problems;
 * with a problem the machine is not given, since something would stand in the wrong place.
 */
export function resolvePlan(plan: MakePlan): { machine: Resolved | null; problems: Problem[] } {
  if (plan.parts.length === 0) return { machine: null, problems: [{ about: "parts", text: "there is no part yet", open: true }] };
  const problems: Problem[] = [];
  const attempt = attemptsInto(problems);
  const sizes = sizesOf(plan);
  const names = [...plan.sizes, ...plan.derived].map((size) => size.name);
  for (const name of new Set(names.filter((one, k) => names.indexOf(one) !== k))) problems.push({ about: name, text: "two sizes have this name" });
  for (const size of plan.sizes) if (size.value < size.min || size.value > size.max) problems.push({ about: size.name, text: `its value ${size.value} is outside its limits ${size.min} to ${size.max}` });
  for (const size of plan.derived) attempt(size.name, () => sizes.value(size.name));
  const ids = [...plan.parts, ...(plan.screws ?? []), ...plan.joints].map((one) => one.id);
  for (const id of new Set(ids.filter((one, k) => ids.indexOf(one) !== k))) problems.push({ about: id, text: "two parts, screws or joints have this id" });
  if (problems.length > 0) return { machine: null, problems };

  const parts = new Map<string, Part>();
  for (const part of plan.parts) {
    const made = attempt(part.id, () => partOf(part, sizes, plan.parts));
    if (made) parts.set(part.id, made);
  }
  if (problems.length > 0) return { machine: null, problems };

  // Each part after those it sits on.
  const planned = new Map(plan.parts.map((part) => [part.id, part]));
  const state = new Map<string, "busy" | "done">();
  const jointOf = new Map(plan.joints.map((joint) => [joint.part, joint]));
  /** Where each copy's port it sits on is: what its joint moves along or about. */
  const seats = new Map<string, { at: Vec; out: Vec }>();
  const place = (id: string): void => {
    if (state.get(id) === "done") return;
    if (state.get(id) === "busy") throw new Error(`"${id}" sits on itself, by way of other parts`);
    state.set(id, "busy");
    const part = parts.get(id)!;
    for (const one of planned.get(id)!.places) {
      const own = part.ports.find((port) => port.name === one.port);
      if (!own) throw new Missing(`it has no port "${one.port}". It has: ${part.ports.map((port) => port.name).join(", ")}`);
      const seat = (on: string | null, base: Matrix, port: Port | null, spot: Vec) => {
        // The wide start of a thread is no seat for a head.
        const sunk = port?.hole?.head && !port.hole.thread && isScrew(part.stock?.item) && part.stock.item !== "countersunk_screw" ? -port.hole.head.depth : 0;
        const gap = one.gap === undefined ? sunk : sizes.value(one.gap);
        const [u, v] = one.shift ? [sizes.value(one.shift[0]), sizes.value(one.shift[1])] : [0, 0];
        const there = times(base, port ? frameAt(port, spot) : SAME);
        const set = times(times(there, moved([u, v, gap])), times(turned([0, 0, 1], one.turn === undefined ? 0 : sizes.value(one.turn)), FACING));
        const copy = `${id}#${part.copies.length + 1}`;
        const out = direction(there, [0, 0, 1]);
        part.copies.push({ id: copy, part: id, place: times(set, back(frameAt(own, own.at))), on, port: own.name, out, joint: jointOf.get(id)?.id ?? null });
        seats.set(copy, { at: point(there, [u, v, gap]), out });
      };
      if (one.on === "ground") {
        seat(null, SAME, null, [0, 0, 0]);
        continue;
      }
      const [, other = "", , nth, portName = ""] = /^([a-z0-9_]+)(#(\d+))?\.([a-z0-9_]+)$/.exec(one.on) ?? [];
      const under = parts.get(other);
      if (!under) throw new Missing(`it sits on "${one.on}", but there is no part "${other}"`);
      place(other);
      const port = under.ports.find((found) => found.name === portName);
      if (!port) throw new Missing(`"${other}" has no port "${portName}". It has: ${under.ports.map((found) => found.name).join(", ")}`);
      const copies = nth ? under.copies.filter((copy) => copy.id === `${other}#${nth}`) : under.copies;
      if (copies.length === 0) throw new Missing(`"${other}" has no copy ${nth ?? "that has a place"}`);
      // A pattern on a pattern, such as a cylinder's four threads on four holes, is one meeting. A part with one place goes to every spot.
      const spots = own.spots.length > 1 ? [port.at] : port.spots;
      for (const copy of copies) for (const spot of spots) seat(copy.id, copy.place, port, spot);
      if (part.copies.length > 200) throw new Error("it would stand in more than 200 places");
    }
    state.set(id, "done");
  };
  // What is under a part comes first, so a fault is told of the part it is in.
  const order = new Set<string>();
  const seen = new Set<string>();
  const queue = (id: string) => {
    if (seen.has(id) || !parts.has(id)) return;
    seen.add(id);
    for (const { on } of planned.get(id)!.places) queue(/^[a-z0-9_]+/.exec(on)![0]);
    order.add(id);
  };
  for (const id of parts.keys()) queue(id);
  for (const id of order) if (attempt(id, () => (place(id), true)) === undefined) return { machine: null, problems };
  for (const part of parts.values()) {
    const twin = part.copies.findIndex((copy, k) => part.copies.slice(0, k).some((other) => shared(placedBox(part.box, copy.place), placedBox(part.box, other.place)) > SAME_PLACE));
    const many = twin > 0 && planned.get(part.id)!.places.find(({ on }) => on !== "ground" && !on.includes("#") && parts.get(on.split(".")[0]!)!.copies.length > 1)?.on;
    if (twin > 0) problems.push({ about: part.id, text: `two of its ${part.copies.length} copies stand in each other${many ? `. It sits on "${many}", and "${many.split(".")[0]}" stands there ${parts.get(many.split(".")[0]!)!.copies.length} times, so it got a copy on each. Name one of them, such as "${many.replace(".", "#1.")}"` : ""}` });
  }
  if (!plan.parts.some((part) => part.places.some((one) => one.on === "ground"))) problems.push({ about: plan.parts[0]!.id, text: 'no part stands on "ground"', open: true });

  const fastened: Resolved["fastened"] = [];
  // Pins come last: they take the room the screws leave.
  for (const entry of (plan.screws ?? []).toSorted((a, b) => Number(Boolean(a.pin)) - Number(Boolean(b.pin))))
    attempt(entry.id, () => {
      const { holes, screws, says } = fasten(entry, parts, sizes);
      for (const { part, port } of holes) parts.get(part)!.ports.push(port);
      const idOf = ({ item, with: chosen }: (typeof screws)[number]) => [item, ...Object.values(chosen)].join("_").toLowerCase();
      fastened.push({ id: entry.id, text: says, head: entry.bracket ? null : headOf(screws[0]!.item), part: idOf(screws[0]!), joins: [entry.through, entry.into].map((name) => parts.get(/^[a-z0-9_]+/.exec(name)![0])!.name) as [string, string] });
      for (const one of screws) {
        const { item, with: chosen, places } = one;
        const id = idOf(one);
        const part = parts.get(id) ?? partOf({ id, name: id, kind: "bought", does: NAMES[item], colour: item === "gusset" ? "aluminium" : "zinc", stock: { item, with: chosen }, places: [] }, sizes);
        parts.set(id, part);
        for (const { at, out, on, along = Math.abs(out[0]) > 0.5 ? [0, 1, 0] : [1, 0, 0] } of places) part.copies.push({ id: `${id}#${part.copies.length + 1}`, part: id, place: frame(at, out, along as Vec), on, port: part.ports[0]!.name, out, joint: null });
      }
    });

  const copies = new Map([...parts.values()].flatMap((part) => part.copies.map((copy) => [copy.id, copy])));
  /** The joint a copy hangs on, its own or that of what it sits on. */
  const heldBy = (copy: Copy | undefined): string | null => (!copy ? null : (copy.joint ?? heldBy(copies.get(copy.on ?? ""))));
  const joints: Joint[] = [];
  const pinOf = ({ port, to }: NonNullable<MakePlan["joints"][number]["pin"]>, part: Part) => {
    const own = part.ports.find(({ name }) => name === port);
    if (!own) throw new Missing(`its pin is at the port "${port}", which "${part.id}" doesn't have`);
    const other = heldBy(parts.get(to)?.copies[0]);
    if (!other) throw new Missing(`it is pinned to "${to}", which no joint moves`);
    return { joint: other, at: point(part.copies[0]!.place, own.at) };
  };
  for (const joint of plan.joints) {
    attempt(joint.id, () => {
      const part = parts.get(joint.part);
      if (!part) throw new Missing(`it moves "${joint.part}", but there is no such part`);
      if (plan.joints.some((other) => other !== joint && other.part === joint.part)) throw new Error(`two joints move "${joint.part}". Put a part between them`);
      const seat = part.copies.map((copy) => seats.get(copy.id)!);
      const axis = joint.axis ? AXIS[joint.axis] : seat[0]!.out;
      if (!joint.axis && seat.some((one) => dot(one.out, axis) < 0.999)) throw new Error(`the copies of "${joint.part}" face different ways: name the \`axis\`, or give each its own part and joint`);
      if (joint.kind === "turn" && part.copies.length > 1) throw new Error(`"${joint.part}" has ${part.copies.length} copies, and a turn moves one`);
      const [from, to] = [sizes.value(joint.from), sizes.value(joint.to)];
      if (to <= from) throw new Error(`its upper limit ${to} must be over its lower one ${from}`);
      if (from > 0 || to < 0) throw new Error("0, where the plan puts the part, must lie within its limits");
      const moves = [...copies.values()].filter((copy) => heldBy(copy) === joint.id).map((copy) => copy.id);
      if (joint.follows && !plan.joints.some((other) => other.id === joint.follows!.joint && other !== joint && !other.follows)) throw new Missing(`it follows "${joint.follows.joint}", which is no joint with a drive of its own`);
      joints.push({ id: joint.id, name: joint.name, kind: joint.kind, axis, origin: seat[0]!.at, from, to, moves, on: heldBy(copies.get(part.copies[0]!.on ?? "")), follows: joint.follows ? { joint: joint.follows.joint, ratio: sizes.value(joint.follows.ratio) } : null, driven: !!joint.follows || plan.cycle.some((step) => "joint" in step && step.joint === joint.id), pin: joint.pin ? pinOf(joint.pin, part) : null, drive: joint.drive });
    });
  }
  if (joints.some(({ pin }) => pin)) for (const text of loopsOf(joints).problems) problems.push({ about: joints.find(({ pin }) => pin)!.id, text, ...(plan.cycle.length === 0 && { open: true as const }) });
  const { steps, holds } = stepsOf(plan, joints, copies, sizes, problems);
  if (problems.length > 0) return { machine: null, problems };
  const { meshes, problems: unmeshed } = meshThem({ parts: [...parts.values()], joints }, heldBy);
  const choices: Choice[] = [];
  for (const { id, rule, parts: about = [], size, use, port, why } of plan.choices ?? [])
    attempt(id, () => {
      const unknown = about.find((one) => !parts.has(one));
      if (unknown) throw new Missing(`its choice is about "${unknown}", and there is no such part`);
      for (const one of rule === "fitting" ? about : []) {
        const air = parts.get(one)!.air;
        if (!air) throw new Error(`its choice is about the air fittings of "${one}", which has no air connection`);
        if (port && !air.ports.some(({ name }) => name === port)) throw new Error(`"${one}" has no air connection "${port}". It has: ${air.ports.map(({ name }) => name).join(", ")}`);
      }
      choices.push({ rule, parts: about, size: size === undefined ? null : over0(sizes.value(size), "size"), use, port, why });
    });
  if (problems.length > 0) return { machine: null, problems };
  const { seams, uneven } = finishThem({ parts: [...parts.values()], joints }, choices);
  const standing = [...parts.values()];
  const fitting = (entry: Fitting): Part => {
    const id = entry.id.replace(/[^a-z0-9]+/g, "_");
    const there = parts.get(id);
    if (there) return there;
    const part = partOf({ id, name: id, kind: "bought", does: AIRS[entry.form], colour: entry.form === "elbow" || entry.form === "silencer" ? "black" : "zinc", stock: { item: "air_fitting", with: { entry: entry.id } }, places: [] }, sizes);
    parts.set(id, part);
    standing.push(part);
    return part;
  };
  // A layout has no screws yet, and no fittings.
  const { aired, unaired, alsoBuy } = plan.screws?.length ? airThem({ parts: standing, joints, steps, holds }, choices, fitting) : { aired: [], unaired: [], alsoBuy: [] };
  for (const part of [...parts.values()]) if (part.stock?.item === "air_fitting" && part.copies.length === 0) parts.delete(part.id);
  const machine: Resolved = { name: plan.name, purpose: plan.purpose, sizes: sizes.all(), parts: [...parts.values()], fastened, joints, steps, holds, meshes, unmeshed, seams, uneven, choices, aired, unaired, alsoBuy, seconds: Math.max(0, ...[...steps, ...holds].map((step) => step.start + step.time)), tolerances: plan.tolerances };
  return { machine, problems };
}

/**
 * A plan that still grows, as far as it can be placed: what needs something that isn't there yet waits in `open`, with why, and what is
 * wrong whatever comes is in `faults`. Neither is in the machine. `machine` is null when nothing can stand yet.
 */
export function resolveSoFar(plan: MakePlan): { machine: Resolved | null; open: Problem[]; faults: Problem[] } {
  const all: Problem[] = [];
  let rest = plan;
  for (;;) {
    const { machine, problems } = resolvePlan(rest);
    all.push(...problems);
    const gone = new Set(problems.map(({ about }) => about));
    const without = <T extends { id: string }>(list: readonly T[]) => list.filter(({ id }) => !gone.has(id));
    const next = { ...rest, parts: without(rest.parts), screws: without(rest.screws ?? []), joints: without(rest.joints), cycle: without(rest.cycle), choices: without(rest.choices ?? []), derived: rest.derived.filter(({ name }) => !gone.has(name)) };
    const fewer = (["parts", "screws", "joints", "cycle", "choices", "derived"] as const).some((key) => next[key].length < (rest[key]?.length ?? 0));
    if (machine || !fewer || next.parts.length === 0) return { machine, open: all.filter(({ open }) => open), faults: all.filter(({ open }) => !open) };
    rest = next;
  }
}

/** The copies a hold names: all of a part, or the one with the number. */
function copiesNamed(name: string, copies: ReadonlyMap<string, Copy>): string[] {
  const found = name.includes("#") ? [...copies.keys()].filter((id) => id === name) : [...copies.values()].filter((copy) => copy.part === name).map((copy) => copy.id);
  if (found.length === 0) throw new Missing(`there is no "${name}" in the machine`);
  return found;
}

/** Everything `id` hangs on with who has what now, itself first. */
function chainOf(id: string, copies: ReadonlyMap<string, Copy>, holders: ReadonlyMap<string, string>): string[] {
  const chain: string[] = [];
  for (let at: string | null = id; at && !chain.includes(at); at = holders.get(at) ?? copies.get(at)?.on ?? null) chain.push(at);
  return chain;
}

/** What can't be with the parts that change hands, step after step as the cycle plays. */
function holdProblems(holds: readonly Hold[], copies: ReadonlyMap<string, Copy>): Problem[] {
  const holders = new Map<string, string>();
  const things = new Set(holds.flatMap((hold) => hold.things));
  const problems: Problem[] = [];
  for (const copy of copies.values()) {
    const held = copy.joint && chainOf(copy.id, copies, holders).find((id) => things.has(id));
    if (held) problems.push({ about: copy.joint!, text: held === copy.id ? `the cycle takes and lets go of "${held}", so no joint can move it: give what holds it the joint` : `it moves "${copy.id}", which hangs on "${held}", and the cycle takes and lets go of that one: a joint hangs on what has one place` });
  }
  for (const { id, things: taken, by } of holds)
    for (const thing of taken) {
      if ((holders.get(thing) ?? copies.get(thing)!.on) === by) problems.push({ about: id, text: `"${by}" has "${thing}" already` });
      else if (chainOf(by, copies, holders).includes(thing)) problems.push({ about: id, text: `"${by}" hangs on "${thing}" itself, so it can't hold it` });
      else holders.set(thing, by);
    }
  return problems;
}

function stepsOf(plan: MakePlan, joints: readonly Joint[], copies: ReadonlyMap<string, Copy>, sizes: Sizes, problems: Problem[]): Pick<Resolved, "steps" | "holds"> {
  const planned = new Map(plan.cycle.map((step) => [step.id, step]));
  const starts = new Map<string, number>();
  const startOf = (id: string, seen: string[] = []): number => {
    const known = starts.get(id);
    if (known !== undefined) return known;
    const step = planned.get(id);
    if (!step) throw new Missing(`there is no step "${id}"`);
    if (seen.includes(id)) throw new Error(`the steps wait for each other in a loop: ${[...seen, id].join(", ")}`);
    const before = step.after ?? step.with;
    const at = (before ? startOf(before, [...seen, id]) + (step.after ? sizes.value(planned.get(before)!.time) : 0) : 0) + sizes.value(step.wait ?? 0);
    starts.set(id, at);
    return at;
  };
  const steps: Step[] = [];
  const holds: Hold[] = [];
  for (const step of plan.cycle) {
    try {
      const [time, wait] = [sizes.value(step.time), sizes.value(step.wait ?? 0)];
      if (!(time > 0 && time <= 120) || wait < 0 || wait > 120) throw new Error(`it takes ${time} s after a wait of ${wait} s: a step takes more than 0 and at most 120 s`);
      const when = { time, start: Number(startOf(step.id).toFixed(4)), after: step.after ?? null, with: step.with ?? null, wait, why: step.why };
      if ("hold" in step) {
        const [by, more] = copiesNamed(step.by, copies);
        if (more) throw new Error(`"${step.by}" stands in the machine more than once: say which one holds it, such as "${by}"`);
        holds.push({ id: step.id, things: copiesNamed(step.hold, copies), by: by!, ...when });
        continue;
      }
      const joint = joints.find((one) => one.id === step.joint);
      if (!joint) throw new Missing(`it moves "${step.joint}", but there is no such joint`);
      if (joint.follows) throw new Error(`"${step.joint}" follows "${joint.follows.joint}": move that one`);
      const to = sizes.value(step.to);
      if (to < joint.from - 1e-6 || to > joint.to + 1e-6) throw new Error(`it goes to ${to}, outside the limits ${joint.from} to ${joint.to} of "${joint.id}"`);
      steps.push({ id: step.id, joint: step.joint, to, ...when });
    } catch (error) {
      problems.push(problemOf(step.id, error));
    }
  }
  steps.sort((a, b) => a.start - b.start);
  holds.sort((a, b) => a.start - b.start);
  problems.push(...holdProblems(holds, copies));
  return { steps, holds };
}
