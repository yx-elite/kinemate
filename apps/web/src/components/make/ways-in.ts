import { add, type Block, type Box, boxOfBlock, boxOfBoxes, type Copy, direction, dot, type Part, placedBox, point, type Resolved, SMALL, type Vec } from "@kinemate/make";
import type { MakeBuild, MakeEntry } from "@kinemate/viewer";

// How a machine goes together before your eyes: which way each part comes in, in which order, and when. Sums only, from
// the plan alone. The order is found backwards, as a fitter would take the machine apart: the highest part that comes off
// straight goes first, with its screws before it. So each way in was checked against just what stands there then.

/** What comes in as one piece. `way` is the way out of its place, and `far` how far out it stands clear, in mm. With `far` 0 no straight way was free. */
export type Insert = { copies: { id: string; way: Vec; far: number }[]; /** The part it is named by. */ part: string; /** A screw, a washer, a pin or a bracket: which of them comes first. Null for a part. */ small: number | null };

/** The small things that hold a joint, in the order a fitter puts them on. */
const RANKS: Record<string, number> = { slot_nut: 0, hammer_bolt: 0, gusset: 1, dowel_pin: 1, washer: 2, spring_washer: 3, hex_nut: 5, flange_nut: 5 };
const SCREW = 4;
/** Two parts that share less than this, in mm, only touch. */
const TOUCH = 0.3;
/** How far clear of the machine a part and a small one stand before they slide in, as a share of the machine's longest side, and the least of it that will do. */
const CLEAR = { part: 0.16, small: 0.05, least: 0.25 };

/** Something round: a point on its axis, and how far from it there is material. A hole has `way`, the way its mouth looks, or none when it goes right through. */
type Round = { at: Vec; axis: Vec; r: number; bore: number };
type Hole = Omit<Round, "bore"> & { through: boolean };
/** A block where it stands in the machine. */
type Solid = { box: Box; round: Round | null };
type Body = { id: string; part: Part; copy: Copy; solids: Solid[]; holes: Hole[]; whole: Box };
type Unit = { bodies: Body[]; ways: Vec[]; small: number | null; lowest: number };

const AXES = [0, 1, 2] as const;
const along = (a: Vec, b: Vec) => dot(a, b) > 0.999;
const back = (way: Vec) => way.map((x) => -x || 0) as Vec;

/** How far `a` goes along `way` until it first shares room with `b`, and until it is past it. Null when it never does. Both stand still at 0. */
export function meets(a: Box, b: Box, way: Vec): [from: number, to: number] | null {
  let [from, to] = [-Infinity, Infinity];
  for (const i of AXES) {
    const [low, high] = [b.from[i] - a.to[i] + TOUCH, b.to[i] - a.from[i] - TOUCH];
    if (low >= high) return null;
    if (Math.abs(way[i]) < 1e-6) {
      if (low >= 0 || high <= 0) return null;
      continue;
    }
    const [x, y] = [low / way[i], high / way[i]];
    from = Math.max(from, Math.min(x, y));
    to = Math.min(to, Math.max(x, y));
  }
  return from < to ? [from, to] : null;
}

/** How far two axes along `way` stand from each other. Infinity when one of them goes another way. */
function aside(a: Pick<Round, "at" | "axis">, b: Pick<Round, "at" | "axis">, way: Vec): number {
  if (Math.abs(dot(a.axis, way)) < 0.999 || Math.abs(dot(b.axis, way)) < 0.999) return Infinity;
  const between = add(a.at, b.at, -1);
  return Math.hypot(...add(between, way, -dot(between, way)));
}

/** Whether the round `a` goes along `way` beside the round `b`, or one of them in the bore of the other. */
function slipsBy(a: Round, b: Round, way: Vec): boolean {
  const apart = aside(a, b, way);
  return apart < Infinity && (apart > a.r + b.r - TOUCH || apart + a.r < b.bore + TOUCH || apart + b.r < a.bore + TOUCH);
}
/** Whether something round comes along `way` out of one of `holes`. */
const comesOut = (round: Round | null, holes: readonly Hole[], way: Vec) => round !== null && holes.some((hole) => (hole.through || dot(hole.axis, way) > 0.999) && aside(round, hole, way) + round.r < hole.r + TOUCH);

/** A part's blocks and holes where `copy` of it stands. */
function bodyOf(part: Part, copy: Copy): Body {
  const roundOf = (block: Block): Round | null => (block.shape === "round" ? { at: point(copy.place, block.at), axis: direction(copy.place, block.axis), r: block.d / 2, bore: block.bore / 2 } : null);
  const holes = part.ports.flatMap(({ hole, spots, out }) =>
    hole ? spots.flatMap((spot) => [{ r: hole.outer / 2, through: hole.depth === null }, ...(hole.head ? [{ r: hole.head.d / 2, through: false }] : [])].map((one): Hole => ({ ...one, at: point(copy.place, spot), axis: direction(copy.place, out) }))) : [],
  );
  return { id: copy.id, part, copy, solids: part.blocks.map((block) => ({ box: placedBox(boxOfBlock(block), copy.place), round: roundOf(block) })), holes, whole: placedBox(part.box, copy.place) };
}

const NOWHERE: Vec = [0, 0, 0];
const moved = ({ from, to }: Box, way: Vec, far = 1): Box => ({ from: add(from, way, far), to: add(to, way, far) });
const meet = (a: Box, b: Box) => AXES.every((i) => a.to[i] - b.from[i] > TOUCH && b.to[i] - a.from[i] > TOUCH);
const touch = (a: Box, b: Box) => AXES.every((i) => a.to[i] - b.from[i] > -TOUCH && b.to[i] - a.from[i] > -TOUCH);
/** How far the front of `box` is along `way`. */
const front = (box: Box, way: Vec) => AXES.reduce<number>((sum, i) => sum + (way[i] > 0 ? box.to[i] : box.from[i]) * way[i], 0);

/** The way a gusset goes into its corner: as straight towards the one side as towards the other. */
const fromCorner = ({ place, out }: Copy): Vec => add(out, direction(place, [1, 0, 0]), 1).map((x) => x * Math.SQRT1_2 || 0) as Vec;
/** Its bolts stand in both slots already, and no straight way leads past two of them. A fitter slides them along with it. */
const slidesAlong = (unit: Unit, other: Unit) => unit.bodies[0]!.part.stock?.item === "gusset" && other.bodies[0]!.part.stock?.item === "hammer_bolt";

/** The pieces that come in, each with the ways its real joints have: out of the face it sits on, and along its screws. */
function unitsOf(machine: Resolved): Unit[] {
  const bodies = new Map<string, Body>();
  for (const part of machine.parts) for (const copy of part.copies) bodies.set(copy.id, bodyOf(part, copy));
  const rankOf = ({ part }: Body) => (part.stock && (RANKS[part.stock.item] ?? (SMALL.has(part.stock.item) ? SCREW : null))) ?? null;
  /** One bought thing whose two halves move on each other, such as a guided cylinder and its front plate, comes as one. */
  const rides = ({ copy, part }: Body) => {
    const on = bodies.get(copy.on ?? "");
    return copy.joint && part.kind === "bought" && on?.part.kind === "bought" ? on : null;
  };
  const units = new Map<string, Body[]>();
  for (const body of bodies.values()) {
    const root = (rides(body) ?? body).id;
    units.set(root, [...(units.get(root) ?? []), body]);
  }
  const small = [...bodies.values()].filter((body) => rankOf(body) !== null);
  return [...units.values()].map((own): Unit => {
    const first = own.find((body) => !rides(body)) ?? own[0]!;
    const rank = rankOf(first);
    const ways = first.part.stock?.item === "gusset" ? [fromCorner(first.copy), first.copy.out] : [first.copy.out];
    if (rank === null) {
      // A part comes the way its screws go in, or against it when they go into it from the other side.
      for (const screw of small) if (own.some((body) => screw.copy.on === body.id)) ways.push(screw.copy.out);
      for (const screw of small) if (rankOf(screw) === SCREW && own.some((body) => screw.copy.on !== body.id && body.solids.some(({ box }) => meet(box, screw.whole)))) ways.push(back(screw.copy.out));
      if (first.part.kind === "product") for (const { axis } of machine.joints) ways.push(axis, back(axis));
    }
    return { bodies: own, ways: ways.filter((way, k) => ways.findIndex((other) => along(way, other)) === k), small: rank, lowest: Math.min(...own.map(({ whole }) => whole.from[2])) };
  });
}

/** Whether `unit` comes off along `way` past all of `others`: how far it then stands clear, or the one that is in its way. */
function wayOut(unit: Unit, way: Vec, others: Iterable<Unit>, clear: number): { far: number } | { by: Unit } {
  let out = 0;
  let wall: { from: number; by: Unit } | null = null;
  for (const other of others) {
    if (other === unit || slidesAlong(unit, other)) continue;
    for (const theirs of other.bodies) {
      if (!unit.bodies.some(({ whole }) => meets(whole, theirs.whole, way))) continue;
      const joined = unit.bodies.some(({ copy }) => copy.on === theirs.id && along(way, copy.out));
      for (const mine of unit.bodies)
        for (const a of mine.solids)
          for (const b of theirs.solids) {
            const met = meets(a.box, b.box, way);
            if (!met || met[1] <= 0) continue;
            const clears = (a.round && b.round && slipsBy(a.round, b.round, way)) || comesOut(a.round, theirs.holes, way) || comesOut(b.round, mine.holes, back(way));
            if (clears && met[0] >= 0) continue;
            // In it already, as a screw in its hole or a stud in a tube: it comes out of it, unless it would go deeper.
            if (met[0] < 0 && (clears || unit.small !== null || joined || front(a.box, way) > front(b.box, way) - TOUCH)) out = Math.max(out, met[1]);
            else if (met[0] < 0) return { by: other };
            else if (!wall || met[0] < wall.from) wall = { from: met[0], by: other };
          }
    }
  }
  if (!wall) return { far: out + clear };
  // Short of what stands further out. It must be out of its place, and a bit more, or nobody sees it come.
  return wall.from - TOUCH >= out + clear * CLEAR.least ? { far: Math.min(out + clear, wall.from - TOUCH) } : { by: wall.by };
}

/** The small things that hold each part. A bracket and its screws, nuts and washers belong to each other: they hold all that one of them holds. */
function holdersOf(units: readonly Unit[]): Map<Unit, Unit[]> {
  const loose = new Set(units.filter((unit) => unit.small !== null));
  const sets: Unit[][] = [];
  for (const first of loose) {
    loose.delete(first);
    const set = [first];
    for (const one of set)
      for (const other of loose) {
        if (!one.bodies[0]!.solids.some((a) => other.bodies[0]!.solids.some((b) => touch(a.box, b.box)))) continue;
        loose.delete(other);
        set.push(other);
      }
    sets.push(set);
  }
  const holds = (one: Unit, unit: Unit) => one.bodies.some((a) => unit.bodies.some((b) => a.copy.on === b.id || (touch(a.whole, b.whole) && b.solids.some(({ box }) => touch(a.whole, box)))));
  return new Map(units.filter((unit) => unit.small === null).map((unit) => [unit, sets.filter((set) => set.some((one) => holds(one, unit))).flat()]));
}

/** Nothing is hidden. */
const NONE: ReadonlySet<string> = new Set();

/** The small things that hold any of `copies`, by their ids. */
export function smallOn(machine: Resolved, copies: ReadonlySet<string>): Set<string> {
  const ids = (units: readonly Unit[]) => units.flatMap(({ bodies }) => bodies.map(({ id }) => id));
  return new Set([...holdersOf(unitsOf(machine))].flatMap(([part, small]) => (part.bodies.some(({ id }) => copies.has(id)) ? ids(small) : [])));
}

/** What of a machine is there already, and what comes to it now, by the ids of the copies. */
export type Arrival = { here: ReadonlySet<string>; comes: ReadonlySet<string> };

/**
 * The order the machine goes together in, and the way in of every copy. The parts in `hidden` are left out, as if they weren't there, but a part still comes the
 * way its screws go. With an `arrival` only what comes is in it, and the rest isn't there yet. A small thing comes only once all that it holds is there.
 */
export function insertsOf(machine: Resolved, hidden: ReadonlySet<string> = NONE, arrival?: Arrival): Insert[] {
  const known = unitsOf(machine);
  const isHere = ({ bodies }: Unit) => arrival !== undefined && arrival.here.has(bodies[0]!.id);
  let units = known.filter(({ bodies }) => !hidden.has(bodies[0]!.part.id));
  if (arrival) {
    const there = new Set(units.filter((unit) => isHere(unit) || unit.bodies.some(({ id }) => arrival.comes.has(id))));
    for (const [part, small] of holdersOf(known)) if (!there.has(part)) for (const one of small) if (!isHere(one)) there.delete(one);
    units = [...there];
  }
  /** What is there stays. */
  const stays = new Set(units.filter(isHere));
  if (units.length === 0) return [];
  const whole = units.flatMap(({ bodies }) => bodies.map((body) => body.whole));
  const long = Math.max(1, ...AXES.map((i) => Math.max(...whole.map(({ to }) => to[i])) - Math.min(...whole.map(({ from }) => from[i]))));
  const standing = new Set(units);
  const parts = units.filter((unit) => unit.small === null);
  const holders = holdersOf(units);
  const unitOf = new Map(units.flatMap((unit) => unit.bodies.map(({ id }) => [id, unit] as const)));
  /** What was in the way the last time. While it stands, nothing has to be worked out again. */
  const blocked = new Map<Unit, Map<Vec, Unit>>();

  const freeOf = (unit: Unit, others: ReadonlySet<Unit>, clear: number) => {
    const known = blocked.get(unit) ?? new Map<Vec, Unit>();
    blocked.set(unit, known);
    for (const way of unit.ways) {
      const by = known.get(way);
      if (by && others.has(by)) continue;
      const found = wayOut(unit, way, others, clear);
      if ("far" in found) return { way, far: found.far };
      known.set(way, found.by);
    }
    return null;
  };
  const insertOf = (unit: Unit, free: { way: Vec; far: number } | null): Insert => ({ part: unit.bodies[0]!.part.id, small: unit.small, copies: unit.bodies.map(({ id, copy }) => ({ id, way: free?.way ?? copy.out, far: free?.far ?? 0 })) });
  /** What holds `unit`, of what still stands. */
  const heldBy = (unit: Unit) => holders.get(unit)!.filter((one) => standing.has(one) && !stays.has(one));

  /**
   * What can't come off by itself may come off with what it sits on, as cups on their arm: a fitter puts those together first.
   * The fewest parts that do, or nothing. The screws that only hold them to each other come along.
   */
  const together = (loose: readonly Unit[], left: readonly Unit[]): { unit: Unit; free: { way: Vec; far: number }; own: Unit[] } | null => {
    const onOf = (unit: Unit) => unit.bodies.flatMap(({ copy }) => unitOf.get(copy.on ?? "") ?? []).find((on) => on !== unit);
    const found: { team: Unit[]; root: Unit; free: { way: Vec; far: number }; inner: Unit[]; own: Unit[] }[] = [];
    const tried = new Set<Unit>();
    for (const unit of loose)
      for (let root = onOf(unit); root && !stays.has(root) && onOf(root) && !tried.has(root); root = onOf(root)) {
        tried.add(root);
        const team = new Set([root]);
        for (let more = true; more; ) {
          const next = left.filter((one) => !team.has(one) && team.has(onOf(one)!));
          next.forEach((one) => team.add(one));
          more = next.length > 0;
        }
        const around = new Set([...team].flatMap(heldBy));
        const outside = new Set(left.filter((one) => !team.has(one)).flatMap(heldBy));
        const inner = [...around].filter((one) => !outside.has(one));
        const all: Unit = { bodies: [...team, ...inner].flatMap(({ bodies }) => bodies), ways: root.ways, small: null, lowest: root.lowest };
        const others = new Set([...standing].filter((one) => !team.has(one) && !around.has(one)));
        const free = freeOf(all, others, long * CLEAR.part);
        if (!free) continue;
        found.push({ team: [...team], root, free, inner, own: [...around].filter((one) => outside.has(one)) });
        break;
      }
    const best = found.sort((a, b) => a.team.length - b.team.length)[0];
    if (!best) return null;
    for (const one of [...best.team, ...best.inner]) standing.delete(one);
    return { unit: { ...best.root, bodies: [...best.team, ...best.inner].flatMap(({ bodies }) => bodies) }, free: best.free, own: best.own };
  };

  /** From the last thing on to the first. */
  const off: Insert[] = [];
  const takeOff = (unit: Unit, free: { way: Vec; far: number } | null) => {
    off.push(insertOf(unit, free));
    standing.delete(unit);
  };
  let last: string | null = null;
  while (standing.size > stays.size) {
    const left = parts.filter((unit) => standing.has(unit) && !stays.has(unit));
    if (left.length === 0) {
      const small = [...standing].filter((unit) => !stays.has(unit)).sort((a, b) => b.small! - a.small!);
      for (const unit of small) takeOff(unit, freeOf(unit, standing, long * CLEAR.small));
      break;
    }
    const held = new Set(left.flatMap((unit) => unit.bodies.flatMap(({ copy }) => unitOf.get(copy.on ?? "") ?? []).filter((on) => on !== unit)));
    // What is carried goes first, then a copy of the part that just went, then the highest.
    const score = (unit: Unit) => (unit.bodies[0]!.part.kind === "product" ? 2e6 : 0) + (unit.bodies[0]!.part.id === last ? 1e6 : 0) + unit.lowest;
    const loose = left.filter((unit) => !held.has(unit)).sort((a, b) => score(b) - score(a));
    let pick = loose[0] ?? left[0]!;
    let free: ReturnType<typeof freeOf> = null;
    for (const unit of loose) {
      const own = new Set(holders.get(unit)!);
      const others = new Set([...standing].filter((one) => !own.has(one)));
      free = freeOf(unit, others, long * CLEAR.part);
      if (!free) continue;
      pick = unit;
      break;
    }
    const team = free ? null : together(loose, left);
    if (team) ({ unit: pick, free } = team);
    // Its screws come off before it, the last one on first.
    const behind: Unit[] = [];
    for (const unit of (team?.own ?? heldBy(pick)).sort((a, b) => b.small! - a.small!)) {
      const way = freeOf(unit, standing, long * CLEAR.small);
      // A nut behind the part goes in before the part does.
      if (!way && standing.has(pick)) behind.push(unit);
      else takeOff(unit, way);
    }
    takeOff(pick, free);
    for (const unit of behind) takeOff(unit, freeOf(unit, standing, long * CLEAR.small));
    last = pick.bodies[0]!.part.id;
  }
  return off.reverse();
}

/** How long a part takes to turn from lines into a solid where it stands clear, and to slide home, in seconds, and the same for small ones. */
const TAKES = { part: { shows: 0.32, slides: 0.6 }, small: { shows: 0.16, slides: 0.42 } };
/** How long after one part the next one starts at the soonest, a copy of the same part, and a small thing after the one under it. */
const APART = { part: 0.2, same: 0.05, small: 0.06 };
/** A part's screws start when it is this far on its way, and it is then home but for a hair. */
const NEARLY = 0.72;

/** Quick at first, then a soft stop: how much of the way is left. The same as the 3D view moves them by. */
const left = (share: number) => (1 - Math.min(1, Math.max(0, share))) ** 3;

type Flying = { boxes: Box[]; way: Vec; far: number; slides: number; home: number; /** The room it takes on its whole way. */ sweep: Box };
const shifted = ({ way, far, slides, home }: Flying, at: number): Vec => add(NOWHERE, way, far * left((at - slides) / (home - slides)));

/** Whether two things on their way go through each other. What lies in each other at home, as a stud in its tube, may: there the later one waits. */
function crash(a: Flying, b: Flying): boolean {
  if (!meet(a.sweep, b.sweep)) return false;
  const [from, to] = [Math.max(Math.min(a.slides, b.slides), 0), Math.min(a.home, b.home)];
  const pairs = a.boxes.flatMap((mine) => b.boxes.flatMap((theirs) => (meet(mine, theirs) ? [] : [[mine, theirs] as const])));
  if (pairs.length < a.boxes.length * b.boxes.length && b.slides < a.slides + NEARLY * (a.home - a.slides)) return true;
  const apart = (at: number) => add(shifted(a, at), shifted(b, at), -1);
  let was = apart(from);
  for (let k = 1; k <= 12; k++) {
    const next = apart(from + ((to - from) * k) / 12);
    // The whole way from one look to the next, or a thin washer would slip through between them.
    const step = add(next, was, -1);
    for (const [mine, theirs] of pairs) {
      const met = meets(moved(mine, was), theirs, step);
      if (met && met[0] < 1 && met[1] > 0) return true;
    }
    was = next;
  }
  return false;
}

/**
 * When each part comes in, in `most` seconds at most: in short steps that lie over each other, but never so that two
 * parts go through each other on the way. A part's screws follow it. What is `hidden` takes no time.
 */
export const buildOf = (machine: Resolved, most: number, hidden: ReadonlySet<string> = NONE) => timed(machine, insertsOf(machine, hidden), most);
/** The same for what comes to a machine that stands in part already. */
export const scheduled = (machine: Resolved, most: number, arrival: Arrival) => timed(machine, insertsOf(machine, NONE, arrival), most);

/** When each of `inserts` comes in, in `most` seconds at most. */
export function timed(machine: Resolved, inserts: readonly Insert[], most: number): MakeBuild & { /** When each part comes, for the words beside the slider. */ steps: { part: string; at: number }[] } {
  const blocks = new Map(machine.parts.flatMap((part) => part.copies.map((copy) => [copy.id, part.blocks.map((block) => placedBox(boxOfBlock(block), copy.place))] as const)));
  const entries: MakeEntry[] = [];
  const steps: { part: string; at: number }[] = [];
  const reach: Box[] = [];
  let flying: Flying[] = [];
  let before = null as { part: string; slides: number } | null;
  /** When the small things on top of the last part may start, and the next one of them on the same axis. */
  let [follows, rank, at] = [0, -1, 0];
  const little = new Set(machine.parts.filter(({ stock }) => stock && (stock.item in RANKS || SMALL.has(stock.item))).flatMap((part) => part.copies.map(({ id }) => id)));
  for (const { part, copies, small } of inserts) {
    const takes = small === null ? TAKES.part : TAKES.small;
    let slides = takes.shows;
    if (small === null) slides = before ? before.slides + (before.part === part ? APART.same : APART.part) : takes.shows;
    else {
      if (small !== rank) at = rank < 0 || small < rank ? follows : at + APART.small;
      rank = small;
      slides = at;
    }
    const own = copies.map(({ id, way, far }): Flying => {
      const boxes = blocks.get(id)!;
      return { boxes, way, far, slides, home: slides + takes.slides, sweep: boxOfBoxes(boxes.flatMap((box) => [box, moved(box, way, far)])) };
    });
    const near = flying.filter((other) => other.home > slides && own.some((mine) => meet(mine.sweep, other.sweep)));
    for (let tries = 0; tries < 60 && own.some((mine) => mine.far > 0 && near.some((other) => other.home > mine.slides && crash(other, mine))); tries++)
      for (const mine of own) {
        mine.slides += 0.04;
        mine.home += 0.04;
      }
    slides = own[0]!.slides;
    flying = [...flying.filter((other) => other.home > slides - 1), ...own];
    copies.forEach(({ id, way, far }, k) => {
      entries.push({ copy: id, way, far, small: little.has(id), from: slides - takes.shows, slides, home: slides + takes.slides });
      if (far > 0) reach.push(own[k]!.sweep);
    });
    if (small !== null) continue;
    if (before?.part !== part) steps.push({ part, at: slides - takes.shows });
    before = { part, slides };
    follows = slides + NEARLY * takes.slides;
    [rank, at] = [-1, follows];
  }
  const long = Math.max(0, ...entries.map(({ home }) => home));
  const by = Math.min(1, most / (long || 1));
  return {
    entries: entries.map((entry) => ({ ...entry, from: entry.from * by, slides: entry.slides * by, home: entry.home * by })),
    steps: steps.map((step) => ({ ...step, at: step.at * by })),
    long: long * by,
    reach: reach.length > 0 ? boxOfBoxes(reach) : null,
  };
}
