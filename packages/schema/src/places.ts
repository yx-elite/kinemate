import { AWAY, carriedThings, GROUND, type MoveProfile, type StepTime, timing, turnsRound } from "./ai-run.ts";
import { along, startOfCycle } from "./motion.ts";
import { linkage, pinLoops } from "./linkage.ts";
import type { PlayedGroup, PlayedMotion, PlayedStep } from "./playback.ts";
import { dot, isStill, jointMove, type Move, minus, movedPoint, type Point, shift, STILL, after, turned, undo, unit } from "./moves.ts";

export { isStill, type Move, movedPoint, STILL, undo } from "./moves.ts";

// Where everything is at any time of the cycle: the one sum the 3D view, the timeline and Kinora
// all read. A slide or turn stands where its moves put it, on top of the group it is mounted on.
// A carried thing, such as a pallet, always has one holder: a belt, a slide or turn, another carried
// thing (a workpiece on its pallet), the ground, or it is away. The holder changes as the cycle
// plays, and the thing keeps its place as it changes hands, so it goes on from where it was left.
// See docs/motion.md.

/** A box as drawn: its lowest and highest corner, in mm in the drawing's frame. */
export type DrawnBox = readonly [Point, Point];

const middle = ([low, high]: DrawnBox): Point => [(low[0] + high[0]) / 2, (low[1] + high[1]) / 2, (low[2] + high[2]) / 2];

/** The box around `box` once `move` moved it: its middle and half its size each way. */
function movedBox(move: Move, [low, high]: DrawnBox): { at: Point; half: Point } {
  const least = [Infinity, Infinity, Infinity];
  const most = [-Infinity, -Infinity, -Infinity];
  for (let corner = 0; corner < 8; corner++) {
    const point = movedPoint(move, [corner & 1 ? high[0] : low[0], corner & 2 ? high[1] : low[1], corner & 4 ? high[2] : low[2]]);
    for (let axis = 0; axis < 3; axis++) {
      least[axis] = Math.min(least[axis], point[axis]);
      most[axis] = Math.max(most[axis], point[axis]);
    }
  }
  return { at: [(least[0] + most[0]) / 2, (least[1] + most[1]) / 2, (least[2] + most[2]) / 2], half: [(most[0] - least[0]) / 2, (most[1] - least[1]) / 2, (most[2] - least[2]) / 2] };
}

type Mover = Exclude<PlayedGroup, { kind: "carried" }>;
type MoveStep = Extract<PlayedStep, { do: "move" }>;

/** How near a slide's top must be to a thing to carry it, in mm: the drawing and the number Kinora read off it never agree to the last millimetre. */
const REACH = 50;
/** How near a station must be to a thing's path along its belt to be a stop on it, in mm: the next belt's stations are further off. */
const BESIDE = 200;
/** A thing this near a station stands at it, in mm. */
export const AT_STATION = 20;
/** How far past its travel, in mm or degrees, the pin may take a group before it counts: the numbers Kinora reads off the drawing are near, not exact. */
const PAST = 0.05;
/** Two things whose boxes go this deep into each other, in mm, stand in the same place: drawings touch and overlap a little. */
const CLASH = 10;

/** Where a carried thing is over a stretch of the cycle: who holds it, and where it stood on its holder as the stretch began. */
type Span = {
  from: number;
  on: string;
  /** Its move in its holder's frame: on a belt, the ground or away, its move in the drawing's frame. */
  base: Move;
  /** A belt's run carrying it `by` mm along `way`: at the belt's `speed` in mm/s, or eased over the whole run when it has none. */
  ride?: { start: number; end: number; way: Point; by: number; speed?: number };
  /** The slide or turn that carries it past its meeting point, and what held it before: it goes back there. */
  taken?: { by: string; rests: string };
  /** What made the holder change: a step's id, or the slide or turn that took or left it. Left out for where it starts. */
  why?: string;
};
/** A carried thing fading out or in: how much of it shows at the end. */
type Fade = { start: number; end: number; to: 0 | 1 };

/** Where one carried thing is at a time. */
export type ThingPlace = { on: string; move: Move; shown: number };
/** A stretch of the cycle with one holder for a thing: from when, who, and what changed it (a step, or the slide or turn that took or left it). */
export type Held = { from: number; on: string; why?: string };

/** The cycle of a motion file worked out: every group's place at any time. */
export type Places = {
  times: Map<string, StepTime>;
  cycle: number;
  /**
   * Each group's move at `t` seconds and how much of it shows, from 0 to 1, by group id; and each
   * mounted belt's, by belt id: the move of what it is mounted on. Whatever stands as drawn, in
   * full, is left out. A copy of a carried thing is never drawn, so it is always in.
   */
  at(t: number): Map<string, { move: Move; shown: number }>;
  /** Where a slide or turn stands on its own travel at `t`, in mm or degrees. */
  position(group: string, t: number): number;
  /** Where the carried thing `id` is at `t`, or undefined for no carried thing. */
  thing(id: string, t: number): ThingPlace | undefined;
  /** Who holds each carried thing over the cycle, first to last, by its id. */
  held: Map<string, Held[]>;
  /**
   * The station the carried thing `id` stands at at `t`, if any: its middle at a station. On a
   * mounted belt that is read on the belt as drawn, as its stations are. None without a box.
   */
  stationOf(id: string, t: number): string | undefined;
  /** Carried things the steps bring to stand in the same place, each pair once, with the moment it first shows: two things can't be in one place, so a step is missing or wrong. */
  readonly clashes: Clash[];
  /** Pinned loops that come apart, or push a group past its travel, somewhere the cycle takes them. */
  readonly pins: PinTrouble[];
};

/** Two carried things that stand in the same place from `from` seconds on. */
export type Clash = { a: string; b: string; from: number };

/**
 * A pinned loop that goes wrong as the cycle plays, at the driver's place `at`: it comes apart there
 * (`apart`: the loop can't close further), or the pin takes one of its groups past its travel.
 */
export type PinTrouble = { pin: string; driver: string; at: number } & ({ kind: "apart" } | { kind: "past"; group: string; to: number });

/** Where between `low` and `high` something that goes one way is no longer `before` a place on it. */
function crossing(low: number, high: number, before: (at: number) => boolean): number {
  for (let step = 0; step < 40; step++) {
    const mid = (low + high) / 2;
    if (before(mid)) low = mid;
    else high = mid;
  }
  return (low + high) / 2;
}

/** How far along its time a move is when it has gone `share` of its way: `along`, the other way round. */
const timeShare = (share: number, profile: MoveProfile): number => crossing(0, 1, (at) => along(at, profile) < share);

/** A stretch of the cycle in which a slide or turn goes one way, from `at` to `to`, set going by the step at `order`: when it starts, and when it passes a place on the way. */
type Stretch = { at: number; to: number; start: number; order: number; passes: (place: number) => number };

/**
 * The meeting point `from` of a group a pin moves, a hair inside when it is right at the end of its way:
 * the drawing's numbers are near, not exact, so the pin may stop a little short of it.
 */
function withinReach(from: number, stretches: readonly Stretch[]): number {
  const least = stretches.reduce((best, { at, to }) => Math.min(best, at, to), Infinity);
  const most = stretches.reduce((best, { at, to }) => Math.max(best, at, to), -Infinity);
  return Math.abs(from - least) <= PAST ? least + PAST : Math.abs(from - most) <= PAST ? most - PAST : from;
}

/**
 * Works out the cycle of `motion`. `boxes` are the groups' boxes as drawn, by group id, measured
 * from the model: carried things need theirs to ride to a station or show up at one, and to be
 * found by the slide or turn that carries them. Without a box a thing still changes hands by a
 * pass step, but no belt and no carrying slide moves it.
 *
 * It is a pure sum of the file: any time gives the same answer, played or dragged to, and the cycle
 * starts with everything where the drawing shows it, but for a slide or turn with its own `startsAt`
 * and a copy of a carried thing, which stands at its station. A copy has the box of the thing it
 * copies, moved there.
 */
export function placesOf(motion: PlayedMotion, drawnBoxes: ReadonlyMap<string, DrawnBox> = new Map()): Places {
  const { times, cycle } = timing([...motion.steps]);
  const startOf = (step: PlayedStep) => times.get(step.id)!.start;
  const movers = new Map(motion.groups.flatMap((group) => (group.kind === "carried" ? [] : [[group.id, group] as const])));
  const belts = new Map(motion.belts.map((belt) => [belt.id, belt]));
  const movesOf = new Map<string, MoveStep[]>();
  for (const step of motion.steps) if (step.do === "move" && movers.has(step.group)) movesOf.set(step.group, [...(movesOf.get(step.group) ?? []), step]);
  for (const moves of movesOf.values()) moves.sort((a, b) => startOf(a) - startOf(b));
  const runs = motion.steps.filter((step): step is Extract<PlayedStep, { do: "run" }> => step.do === "run" && belts.has(step.belt));

  /** How far a belt has run by `t`, in mm: its speed for as long as its runs went. */
  const beltRan = (id: string, t: number): number => {
    let seconds = 0;
    for (const run of runs) {
      if (run.belt !== id) continue;
      const { start, end } = times.get(run.id)!;
      seconds += Math.max(0, Math.min(t, end) - start);
    }
    return seconds * (belts.get(id)?.speed ?? 0);
  };

  // The pinned loops: their drivers move as their steps say, and the pin moves the rest.
  const linkages = pinLoops(movers, new Set(movesOf.keys())).loops.flatMap(({ driver, ...loop }) => (driver === undefined ? [] : [{ ...loop, driver, linkage: linkage({ ...loop, driver }, movers) }]));
  const followed = new Map(linkages.flatMap((loop) => loop.followers.map((id, index) => [id, { loop, index }] as const)));

  /** Where a slide or turn stands on its own travel at `t`: each move takes it on from where the one before left it. A turn that follows a belt turns as far as the belt has run, and a group a pin moves goes where its loop's driver puts it. */
  const position = (id: string, t: number): number => {
    const group = movers.get(id);
    if (!group) return 0;
    const pinned = followed.get(id);
    if (pinned) return pinned.loop.linkage.follow(position(pinned.loop.driver, t))[pinned.index];
    let at = startOfCycle(group);
    if (group.kind === "turn" && group.drivenBy) return at + (beltRan(group.drivenBy.belt, t) / (Math.PI * group.drivenBy.diameter)) * 360;
    for (const move of movesOf.get(id) ?? []) {
      const { start, end } = times.get(move.id)!;
      if (t <= start) break;
      if (t >= end) at = move.to;
      else return at + (move.to - at) * along((t - start) / move.time, move.profile);
    }
    return at;
  };

  /** A slide or turn's move at `t`: its own, on top of the move of the group it is mounted on. */
  const moverMove = (id: string, t: number, seen: readonly string[] = []): Move => {
    const group = movers.get(id);
    if (!group || seen.includes(id)) return STILL;
    const own = jointMove(group, position(id, t));
    return group.on === undefined ? own : after(moverMove(group.on, t, [...seen, id]), own);
  };

  const things = carriedThings(motion.groups);
  const thingIds = new Set(things.map((thing) => thing.id));
  const startsOn = new Map(things.map((thing) => [thing.id, thing.on ?? GROUND]));
  const boxes = new Map(drawnBoxes);
  for (const thing of things) if (thing.copyOf !== undefined && boxes.has(thing.copyOf)) boxes.set(thing.id, boxes.get(thing.copyOf)!);
  const copyIds = new Set(things.flatMap((thing) => (thing.copyOf === undefined ? [] : [thing.id])));
  /** Where each copy starts, in its holder's frame: its box's middle at its station, as stations are placed on what holds them as drawn. */
  const copyStart = new Map(
    things.flatMap((thing) => {
      const station = motion.stations.find((found) => found.name === thing.at);
      const box = boxes.get(thing.id);
      return thing.copyOf !== undefined && station && box ? [[thing.id, shift(minus(station.at, middle(box)))] as const] : [];
    }),
  );
  /** Who holds a carried thing that holds it in turn, as the cycle starts: a loop of holders is refused by the checks, but a thing in one still stands on the ground. */
  const firstHolder = (id: string): string => {
    const seen = [id];
    for (let on = startsOn.get(id)!; thingIds.has(on); on = startsOn.get(on)!) {
      if (seen.includes(on)) return GROUND;
      seen.push(on);
    }
    return startsOn.get(id)!;
  };
  const spans = new Map<string, Span[]>(things.map((thing) => [thing.id, [{ from: 0, on: firstHolder(thing.id), base: copyStart.get(thing.id) ?? STILL }]]));
  const fades = new Map<string, Fade[]>();
  const spanAt = (id: string, t: number) => spans.get(id)!.findLast((span) => span.from <= t)!;
  /** The carried things that hold `id` at `t`, nearest first, and the holder at the bottom: a belt, a slide or turn, the ground or away. */
  const chainOf = (id: string, t: number): { things: string[]; bottom: string } => {
    const held: string[] = [];
    let on = spanAt(id, t).on;
    while (thingIds.has(on) && !held.includes(on) && on !== id) {
      held.push(on);
      on = spanAt(on, t).on;
    }
    return { things: held, bottom: on };
  };
  /** A belt's move at `t`: the move of the slide or turn it is mounted on, or none. */
  const beltMove = (id: string, t: number): Move => {
    const on = belts.get(id)?.on;
    return on === undefined ? STILL : moverMove(on, t);
  };
  /**
   * The move of whoever holds a thing: a slide or turn, a mounted belt, or another carried thing;
   * nothing for a belt that stands still, the ground or away. `seen` stops a loop.
   */
  const holderMove = (on: string, t: number, seen: readonly string[]): Move =>
    movers.has(on) ? moverMove(on, t) : belts.has(on) ? beltMove(on, t) : thingIds.has(on) && !seen.includes(on) ? worldOf(spanAt(on, t), t, [...seen, on]) : STILL;
  /** A thing's move in the drawing's frame at `t`, on the stretch `span`: its own place, on top of its holder's move. */
  function worldOf(span: Span, t: number, seen: readonly string[] = []): Move {
    let own = span.base;
    if (span.ride) {
      const { start, end, way, by, speed } = span.ride;
      const gone = speed !== undefined ? Math.min(by, speed * Math.max(0, Math.min(t, end) - start)) : by * (t >= end ? 1 : t <= start ? 0 : along((t - start) / (end - start), "smooth"));
      if (gone !== 0) own = after(shift([way[0] * gone, way[1] * gone, way[2] * gone]), own);
    }
    return after(holderMove(span.on, t, seen), own);
  }
  /** A thing changes hands at `t` and keeps its place, or stands where `world` puts it. */
  const hand = (id: string, t: number, on: string, rest: Pick<Span, "taken" | "why">, world?: Move) => {
    const list = spans.get(id)!;
    const now = world ?? worldOf(list.at(-1)!, t, [id]);
    const next: Span = { from: t, on, base: after(undo(holderMove(on, t, [id])), now), ...rest };
    // A change at the very moment of the last one takes its place.
    if (list.at(-1)!.from === t) list[list.length - 1] = next;
    else list.push(next);
  };

  /**
   * Whether the slide or turn `group` reaches the thing `id` at `t`: the thing stands on it, ahead
   * of it along its way, or at a turn's side. A thing another carried thing holds is never reached
   * on its own: it comes along with its holder.
   */
  const reaches = (group: Mover, id: string, t: number): boolean => {
    const own = boxes.get(group.id);
    const box = boxes.get(id);
    const span = spans.get(id)!.at(-1)!;
    if (!own || !box || span.on === AWAY || thingIds.has(span.on)) return false;
    const move = moverMove(group.id, t);
    const mine = movedBox(move, own);
    const theirs = movedBox(worldOf(span, t), box);
    const apart = minus(theirs.at, mine.at);
    if (group.kind === "turn") return apart.every((value, axis) => Math.abs(value) <= mine.half[axis] + theirs.half[axis] + AT_STATION);
    const way = turned(move, unit(group.axis));
    const ahead = dot(apart, way);
    const beside = apart.map((value, axis) => Math.abs(value - ahead * way[axis]) <= mine.half[axis] + 1);
    const reach = (half: Point) => Math.abs(way[0]) * half[0] + Math.abs(way[1]) * half[1] + Math.abs(way[2]) * half[2];
    return ahead > 0 && beside.every(Boolean) && ahead - reach(mine.half) - reach(theirs.half) <= REACH;
  };

  type Change = { at: number; order: number } & ({ kind: "pass"; step: Extract<PlayedStep, { do: "pass" }> } | { kind: "meet"; group: Mover; up: boolean } | { kind: "run"; step: Extract<PlayedStep, { do: "run" }> });
  const changes: Change[] = [];
  motion.steps.forEach((step, order) => {
    if (step.do === "pass" && spans.has(step.thing)) changes.push({ at: startOf(step), order, kind: "pass", step });
    if (step.do === "run" && belts.has(step.belt)) changes.push({ at: startOf(step), order, kind: "run", step });
  });
  /**
   * How a slide or turn goes through the cycle, as stretches that each go one way: its own moves; for one
   * that turns with a belt, the belt's runs; and for one a pin moves, its driver's stretches cut into
   * pieces of 1 mm or degree at most, as the pin may turn it round on the way.
   */
  const stretchesOf = (group: Mover): Stretch[] => {
    const pinned = followed.get(group.id);
    if (pinned) {
      const { driver, linkage } = pinned.loop;
      const follow = (place: number) => linkage.follow(place)[pinned.index]!;
      return stretchesOf(movers.get(driver)!).flatMap((whole) => {
        const pieces = Math.max(1, Math.ceil(Math.abs(whole.to - whole.at)));
        const cuts = Array.from({ length: pieces + 1 }, (_, cut) => whole.at + ((whole.to - whole.at) * cut) / pieces);
        const stands = cuts.map(follow);
        return cuts.slice(1).map((end, piece): Stretch => {
          const [begin, at, to] = [cuts[piece]!, stands[piece]!, stands[piece + 1]!];
          const passes = (place: number) => whole.passes(crossing(begin, end, (driven) => (to > at ? follow(driven) < place : follow(driven) > place)));
          return { at, to, start: piece === 0 ? whole.start : whole.passes(begin), order: whole.order, passes };
        });
      });
    }
    if (group.kind === "turn" && group.drivenBy) {
      const { belt } = group.drivenBy;
      const its = runs.filter((run) => run.belt === belt).sort((a, b) => startOf(a) - startOf(b));
      return its.map((run): Stretch => {
        const { start, end } = times.get(run.id)!;
        return { at: position(group.id, start), to: position(group.id, end), start, order: motion.steps.indexOf(run), passes: (place) => crossing(start, end, (t) => position(group.id, t) < place) };
      });
    }
    const moves = movesOf.get(group.id) ?? [];
    return moves.map((move, index): Stretch => {
      const at = moves[index - 1]?.to ?? startOfCycle(group);
      return { at, to: move.to, start: startOf(move), order: motion.steps.indexOf(move), passes: (place) => startOf(move) + move.time * timeShare((place - at) / (move.to - at), move.profile) };
    });
  };
  // When each carrying slide or turn takes what it reaches and lets it go. It takes it as it passes
  // its meeting point on its way out, or sets out from there. One that lifts lets it go as it comes
  // back to that point; one that pushes, the moment it starts back, so the thing stays where it was
  // pushed.
  for (const group of movers.values()) {
    if (!group.carries) continue;
    const { way = "lifts" } = group.carries;
    const stretches = stretchesOf(group);
    const from = followed.has(group.id) ? withinReach(group.carries.from, stretches) : group.carries.from;
    for (const { at, to, start, order, passes } of stretches) {
      // To the millionth of a second, so an even move meets at a round time.
      const passing = () => Math.round(passes(from) * 1e6) / 1e6;
      // As it sets out from its meeting point it takes what is there by then: also what it set down itself that very moment, or a pass step did.
      if (to > at && at === from) changes.push({ at: Math.max(start, passing()), order: motion.steps.length, kind: "meet", group, up: true });
      else if (at < from && to >= from) changes.push({ at: passing(), order, kind: "meet", group, up: true });
      else if (way === "lifts" && to < at && at >= from && to <= from) changes.push({ at: passing(), order, kind: "meet", group, up: false });
      else if (way === "pushes" && to < at) changes.push({ at: start, order, kind: "meet", group, up: false });
    }
    // The cycle starts with it holding what the drawing shows on it. One that starts right at its
    // meeting point holds it too, as a jaw drawn closed on its part does, unless it sets out from there
    // first, or can't go further in, as a pop-up that is down.
    const starts = position(group.id, 0);
    const first = stretches.find(({ at, to }) => to !== at);
    if (starts < from || (starts === from && (first ? first.to > from : from === 0))) continue;
    for (const thing of things) if (reaches(group, thing.id, 0)) hand(thing.id, 0, group.id, { taken: { by: group.id, rests: spans.get(thing.id)!.at(-1)!.on } });
  }
  // A thing changes hands before a belt that starts at the same moment carries what is on it.
  changes.sort((a, b) => a.at - b.at || Number(a.kind === "run") - Number(b.kind === "run") || a.order - b.order);

  const stations = motion.stations;
  /** The belt's run `step` carries the thing from `t` until the run ends: to the run's station, or to the next one ahead. */
  const ride = (id: string, step: Extract<PlayedStep, { do: "run" }>, t: number) => {
    const was = spans.get(id)!.at(-1)!;
    const box = boxes.get(id);
    if (was.on !== step.belt || !box) return;
    const way = unit(belts.get(step.belt)!.direction);
    // On the belt as drawn: a mounted belt carries along its own direction, and its stations are places on it as drawn.
    const own = after(undo(beltMove(step.belt, t)), worldOf(was, t));
    const centre = movedPoint(own, middle(box));
    const stops = stations.map((station) => {
      const to = minus(station.at, centre);
      const by = dot(to, way);
      return { name: station.name, by, beside: Math.hypot(to[0] - way[0] * by, to[1] - way[1] * by, to[2] - way[2] * by) };
    });
    // The next station ahead beside its path; when none is beside it, such as for pallets of two belts in one group, any station ahead.
    const ahead = stops.filter((found) => found.by > 1).sort((a, b) => a.by - b.by);
    const stop = step.to === undefined ? (ahead.find((found) => found.beside <= BESIDE) ?? ahead[0]) : stops.find((found) => found.name === step.to);
    if (!stop || stop.by <= 0) return;
    const end = times.get(step.id)!.end;
    // At its speed a belt carries the thing only as far as the run lasts, and the thing waits at its station once it reaches it.
    const speed = belts.get(step.belt)!.speed;
    const by = speed === undefined ? stop.by : Math.min(stop.by, speed * (end - t));
    const next: Span = { from: t, on: step.belt, base: own, ride: { start: t, end, way, by, ...(speed !== undefined && { speed }) }, ...(was.from === t && was.why !== undefined && { why: was.why }) };
    if (was.from === t) spans.get(id)![spans.get(id)!.length - 1] = next;
    else spans.get(id)!.push(next);
  };
  /** A thing that comes onto a belt while it runs rides the rest of that run. */
  const join = (id: string, on: string, t: number) => {
    const running = runs.find((step) => step.belt === on && startOf(step) < t && t < times.get(step.id)!.end);
    if (running) ride(id, running, t);
  };

  for (const change of changes) {
    const t = change.at;
    if (change.kind === "pass") {
      const { step } = change;
      const was = spans.get(step.thing)!.at(-1)!;
      const station = step.at === undefined ? undefined : stations.find((found) => found.name === step.at);
      const box = boxes.get(step.thing);
      // Showing up at a station: its middle as drawn goes to the station, turned as drawn. A station of a mounted belt is a place on the belt as drawn, so it moves with the belt.
      const world = station && box ? after(belts.has(step.to) ? beltMove(step.to, t) : STILL, shift(minus(station.at, middle(box)))) : undefined;
      const fade = step.to === AWAY ? 0 : was.on === AWAY ? 1 : undefined;
      if (fade !== undefined) fades.set(step.thing, [...(fades.get(step.thing) ?? []), { start: t, end: t + step.time, to: fade }]);
      // A thing can't come to hold what holds it: it stays on the ground where it is instead.
      const to = thingIds.has(step.to) && (step.to === step.thing || chainOf(step.to, t).things.includes(step.thing)) ? GROUND : step.to;
      hand(step.thing, t, to, { why: step.id }, world);
      join(step.thing, to, t);
    } else if (change.kind === "meet") {
      const { group, up } = change;
      for (const thing of things) {
        const was = spans.get(thing.id)!.at(-1)!;
        if (up && was.taken?.by !== group.id && reaches(group, thing.id, t)) hand(thing.id, t, group.id, { taken: { by: group.id, rests: was.on }, why: group.id });
        else if (!up && was.taken?.by === group.id) {
          hand(thing.id, t, was.taken.rests, { why: group.id });
          join(thing.id, was.taken.rests, t);
        }
      }
    } else for (const thing of things) ride(thing.id, change.step, t);
  }

  /** A thing's own fade alone, at `t`. */
  const ownShown = (id: string, t: number): number => {
    let shown = 1;
    for (const fade of fades.get(id) ?? []) {
      if (t <= fade.start) break;
      if (t >= fade.end) shown = fade.to;
      else return shown + (fade.to - shown) * ((t - fade.start) / (fade.end - fade.start));
    }
    return shown;
  };
  /** How much of a thing shows at `t`: its own fade, and never more than what holds it. */
  const shownAt = (id: string, t: number) => Math.min(ownShown(id, t), ...chainOf(id, t).things.map((holder) => ownShown(holder, t)));
  const thing = (id: string, t: number): ThingPlace | undefined => {
    if (!spans.has(id)) return undefined;
    const span = spanAt(id, t);
    return { on: span.on, move: worldOf(span, t, [id]), shown: shownAt(id, t) };
  };

  const held = new Map<string, Held[]>();
  for (const [id, list] of spans) {
    const stretches: Held[] = [];
    for (const span of list) if (stretches.at(-1)?.on !== span.on) stretches.push({ from: span.from, on: span.on, ...(span.why !== undefined && { why: span.why }) });
    held.set(id, stretches);
  }

  /**
   * Two things in one place, looked for as each step ends and as the cycle ends. A pair the drawing
   * shows that way is left out. Each thing is placed once a moment, not once for each other thing,
   * so a line of 50 pallets and 700 steps takes milliseconds, not seconds.
   */
  function findClashes(): Clash[] {
    type Placed = { box: { at: Point; half: Point }; out: boolean; holders: readonly string[] };
    /** Whether two boxes go into each other deeper than drawings touch. */
    const overlap = (mine: Placed["box"], theirs: Placed["box"]) => mine.at.every((value, axis) => mine.half[axis] + theirs.half[axis] - Math.abs(value - theirs.at[axis]) > CLASH);
    const boxed = things.flatMap((thing) => {
      const box = boxes.get(thing.id);
      return box ? [{ ...thing, box, drawn: movedBox(STILL, box) }] : [];
    });
    /** The first moment of each pair still looked for, by the pair's place in `boxed`; null once it clashes as drawn and so is left out. */
    const open = new Map<number, number | undefined>();
    boxed.forEach((a, i) => {
      for (let j = i + 1; j < boxed.length; j++) {
        const b = boxed[j]!;
        // A copy is never drawn, so it may stand where something is drawn only by mistake.
        if (a.copyOf === undefined && b.copyOf === undefined && overlap(a.drawn, b.drawn)) continue;
        open.set(i * boxed.length + j, undefined);
      }
    });
    const moments = [...new Set([0, ...[...times.values()].map((time) => time.end)])].sort((a, b) => a - b);
    for (const t of moments) {
      if (![...open.values()].includes(undefined)) break;
      const placed: Placed[] = boxed.map(({ id, box }) => {
        const chain = chainOf(id, t);
        return { box: movedBox(thing(id, t)!.move, box), out: chain.bottom === AWAY, holders: chain.things };
      });
      for (const [pair, from] of open) {
        if (from !== undefined) continue;
        const [i, j] = [Math.floor(pair / boxed.length), pair % boxed.length];
        const [one, other] = [placed[i]!, placed[j]!];
        // A thing and what holds it, directly or through others, never clash, nor does a thing out of the machine: away, or held by what is.
        if (one.out || other.out || one.holders.includes(boxed[j]!.id) || other.holders.includes(boxed[i]!.id)) continue;
        if (overlap(one.box, other.box)) open.set(pair, t);
      }
    }
    return [...open].flatMap(([pair, from]) => (from === undefined ? [] : [{ a: boxed[Math.floor(pair / boxed.length)]!.id, b: boxed[pair % boxed.length]!.id, from }]));
  }

  /** Where each pinned loop comes apart, or pushes a group past its travel, over the places its driver goes in the cycle. */
  function pinTroubles(): PinTrouble[] {
    return linkages.flatMap((loop) => {
      const driver = movers.get(loop.driver)!;
      const { reach, round, table } = loop.linkage;
      const spins = turnsRound(driver);
      const goes = [startOfCycle(driver), ...(movesOf.get(loop.driver) ?? []).map((move) => move.to)];
      const [low, high] = spins ? [-Infinity, Infinity] : [Math.min(...goes), Math.max(...goes)];
      const found: PinTrouble[] = [];
      const trouble = { pin: loop.pin, driver: loop.driver };
      // Where the driver goes past the places the loop closes at: one that spins must close it all the way round.
      const apart = spins ? (round ? undefined : reach[1]) : low < reach[0] - PAST ? reach[0] : high > reach[1] + PAST ? reach[1] : undefined;
      if (apart !== undefined) found.push({ ...trouble, kind: "apart", at: apart });
      const rows = [...table.filter((row) => row.at > low && row.at < high), ...(spins ? [] : [low, high].map((at) => ({ at, follow: loop.linkage.follow(at) })))];
      loop.followers.forEach((id, index) => {
        const group = movers.get(id)!;
        if (turnsRound(group)) return;
        const least = rows.reduce((best, row) => (row.follow[index] < best.follow[index] ? row : best));
        const most = rows.reduce((best, row) => (row.follow[index] > best.follow[index] ? row : best));
        if (least.follow[index] < -PAST) found.push({ ...trouble, kind: "past", group: id, to: least.follow[index], at: least.at });
        if (most.follow[index] > group.travel + PAST) found.push({ ...trouble, kind: "past", group: id, to: most.follow[index], at: most.at });
      });
      return found;
    });
  }

  // Only Kinora's words read the clashes and the pins' trouble: the 3D view and the timeline never
  // ask, so they are worked out the first time they are read.
  let clashes: Clash[] | undefined;
  let pins: PinTrouble[] | undefined;
  return {
    times,
    cycle,
    get pins() {
      return (pins ??= pinTroubles());
    },
    position,
    thing,
    held,
    get clashes() {
      return (clashes ??= findClashes());
    },
    at(t) {
      const found = new Map<string, { move: Move; shown: number }>();
      for (const id of movers.keys()) {
        const move = moverMove(id, t);
        if (!isStill(move)) found.set(id, { move, shown: 1 });
      }
      for (const id of belts.keys()) {
        const move = beltMove(id, t);
        if (!isStill(move)) found.set(id, { move, shown: 1 });
      }
      for (const id of spans.keys()) {
        const place = thing(id, t)!;
        if (place.shown < 1 || !isStill(place.move) || copyIds.has(id)) found.set(id, { move: place.move, shown: place.shown });
      }
      return found;
    },
    stationOf: (id, t) => {
      const box = boxes.get(id);
      const place = thing(id, t);
      if (!box || !place) return undefined;
      const { bottom } = chainOf(id, t);
      const point = movedPoint(after(undo(belts.has(bottom) ? beltMove(bottom, t) : STILL), place.move), middle(box));
      return stations.find((station) => Math.hypot(...minus(station.at, point)) <= AT_STATION)?.name;
    },
  };
}

/** Whether `path` is `other`, or a part or sub-assembly inside it. */
export const inside = (path: string, other: string) => path === other || path.startsWith(`${other}/`);

/** The one of `movers` that moves the part or sub-assembly at `path`: the one it is, or is inside. */
export const moverOf = <T extends { parts: readonly string[] }>(movers: readonly T[], path: string): T | undefined => movers.find((mover) => mover.parts.some((part) => inside(path, part)));

/**
 * The box as drawn of each of `movers`, by its id: around the parts it names, and the parts inside a
 * sub-assembly it names, from the part list's boxes. One none of whose parts has a box is left out.
 * Goes through the part list once for all of them, and looks each part up by its path and the
 * sub-assemblies it is in: comparing every part with every name took seconds on a big machine.
 */
export function boxesAround(movers: readonly { id: string; parts: readonly string[] }[], parts: readonly { path: string; box: DrawnBox }[]): Map<string, DrawnBox> {
  const boxes = movers.map(({ id }) => ({ id, low: [Infinity, Infinity, Infinity], high: [-Infinity, -Infinity, -Infinity] }));
  const naming = new Map<string, typeof boxes>();
  for (const [index, mover] of movers.entries()) {
    for (const path of mover.parts) {
      const named = naming.get(path);
      if (named) named.push(boxes[index]!);
      else naming.set(path, [boxes[index]!]);
    }
  }
  for (const { path, box } of parts) {
    // The part itself, then each sub-assembly it is in, from the inside out.
    for (let end = path.length; end > 0; end = path.lastIndexOf("/", end - 1)) {
      for (const { low, high } of naming.get(path.slice(0, end)) ?? []) {
        for (let axis = 0; axis < 3; axis++) {
          low[axis] = Math.min(low[axis]!, box[0][axis]!);
          high[axis] = Math.max(high[axis]!, box[1][axis]!);
        }
      }
    }
  }
  return new Map(boxes.flatMap(({ id, low, high }) => (low[0] === Infinity ? [] : [[id, [low as unknown as Point, high as unknown as Point]] as const])));
}

/**
 * The box as drawn around the parts at `paths`, and the parts inside a sub-assembly one names, from
 * the part list's boxes. None when none of them has a box. For many movers, use `boxesAround`.
 */
export const boxAround = (paths: readonly string[], parts: readonly { path: string; box: DrawnBox }[]): DrawnBox | undefined => boxesAround([{ id: "", parts: paths }], parts).get("");

/**
 * The box as drawn of each group the cycle places by its box, the carried things and the slides and
 * turns that carry them, by group id, from the part list's boxes. A group none of whose parts has a
 * box is left out. The helper works the cycle out with these; the 3D view measures its own from the
 * model.
 */
export const boxesOf = (groups: readonly PlayedGroup[], parts: readonly { path: string; box: DrawnBox }[]): Map<string, DrawnBox> =>
  boxesAround(
    groups.filter((group) => group.kind === "carried" || group.carries),
    parts,
  );

/** The middle of a box as drawn. */
export const boxMiddle = middle;
