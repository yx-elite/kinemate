import { AWAY, boxesOf, boxMiddle, editStep, type Group, GROUND, type MotionFile, type MotionStep, pinLoops, placesOf, type Places, type UpdateAnswers, type UpdateQuestion } from "@kinemate/schema";
import { cross, dot, minus, type Move, movedPoint, type Point, shift, STILL, turnAbout, turned, undo, unit } from "@kinemate/schema/moves";
import { type Mover, NEAR, round } from "./part-fates.ts";
import type { PartList } from "./part-tree.ts";

/** A motion on the parts it belongs to. */
type Played = { motion: MotionFile; list: PartList };
type Reach = Extract<UpdateQuestion, { asks: "reach" }>;
/** A slide or turn takes a thing at a `pass` step, or puts it down on `at`. With no `step` it has the thing from the start. */
type HandOver = { does: Reach["does"]; step?: string; thing: string; who: string; at: string; t: number };
/** A hand-over that no longer fits: the point `from` of the slide or turn stops `off` away from where it must be, in mm. */
type Missed = HandOver & { from: Point; off: Point };
/** The step that would bring `mover` there: it ends at `to`, and must end `by` further. `left` is how far off it still is then. */
type Fix = { mover: Mover; step: string; to: number; by: number; left: number };

const far = (off: Point) => Math.hypot(...off);

/**
 * Asks where a slide or turn must stop when the newer file moved a place it takes something from or puts it
 * down at: the steps still end where they did. It plays both cycles and compares each `pass` step to or
 * from a slide or turn. `went` is the move of a thing's drawing, or undefined when nobody knows it. Gives
 * the steps with the answers in them.
 *
 * A thing that a slide or turn has from the start is looked at when that one `isElsewhere`: only its drawing
 * went along its travel. A thing that stayed where it was is then drawn beside it.
 *
 * What a slide or turn takes by itself (`carries`) isn't looked at, and neither is what lies on a belt or the ground at no
 * station: nothing says where on it is right.
 */
export function askReach({ was, now, went, isElsewhere }: { was: Played; now: Played; went: (id: string) => Move | undefined; isElsewhere: (id: string) => boolean }, ask: (question: Reach, fits: (answer: UpdateAnswers[string]) => boolean) => number): MotionStep[] {
  if (!was.motion.steps.some((step) => step.do === "pass") && !was.motion.groups.some(({ id }) => isElsewhere(id))) return now.motion.steps;
  let { steps } = now.motion;
  const before = standing(was);
  const boxes = boxesOf(now.motion.groups, now.list.parts);
  /** The hand-overs there is no more to ask about, and the steps that have an answer. */
  const [done, answered] = [new Set<string>(), new Set<string>()];
  for (;;) {
    const after = standing({ ...now, motion: { ...now.motion, steps } }, boxes);
    const missed = before.handOvers.flatMap((one): (Missed & { fix?: Fix })[] => {
      const missed = done.has(keyOf(one)) || (!one.step && !isElsewhere(one.who)) ? undefined : missedBy(one, before, after, went);
      if (!missed || far(missed.off) <= NEAR) return [];
      const fix = fixOf(missed, after, answered);
      return [{ ...missed, ...(fix && { fix }) }];
    });
    const [first] = missed.sort((a, b) => a.t - b.t);
    if (!first) return steps;
    const { fix, who, does, thing, step, off } = first;
    // The same change of the machine moved them all. What no step can bring there is one question, however far off each is.
    const alike = missed.filter((one) => one.who === who && one.does === does && one.fix?.mover.id === fix?.mover.id && (!fix || (far(minus(one.off, off)) <= NEAR && Math.abs(one.fix!.by - fix.by) < SAME_BY)));
    const mover = fix?.mover ?? after.movers.get(who)!;
    const spins = mover.kind === "turn" && mover.spins;
    /** A place on the travel, which can have more digits than an answer. */
    const onTravel = (at: number) => Math.max(spins ? round(at, 3) : Math.min(round(at, 3), mover.travel), 0);
    const to = fix?.to ?? onTravel(after.places.position(who, first.t));
    const suggested = fix ? onTravel(to + fix.by) : to;
    const ends = new Set(alike.flatMap((one) => one.fix?.step ?? []));
    const question: Reach = { id: ["reach", step ?? `start:${thing}`, ...(fix ? [mover.id] : [])].join(":"), things: [mover.id], asks: "reach", does, thing, passes: alike.flatMap((one) => one.step ?? []), steps: [...ends], travel: mover.travel, to, off: [round(off[0], 3), round(off[1], 3), round(off[2], 3)], suggested };
    const must = ask(question, (answer) => typeof answer === "number" && Number.isFinite(answer) && answer >= 0 && (spins || answer <= mover.travel));
    // Where someone wants another end, it is as they want it.
    if (!fix || must !== suggested) for (const one of alike) done.add(keyOf(one));
    for (const id of ends) answered.add(id);
    if (must !== to) steps = steps.map((found) => (found.do === "move" && ends.has(found.id) ? editStep(found, { ...found, to: found.to === to ? must : onTravel(found.to + must - to) }) : found));
  }
}

/** Two steps that must end this much further, in mm or degrees, must end as much further. */
const SAME_BY = 0.05;
const keyOf = ({ step, does, thing }: HandOver) => `${does} ${step ?? `start ${thing}`}`;

/** Where everything stands as a motion plays, and what changes hands. */
type Standing = ReturnType<typeof standing>;
function standing({ motion, list }: Played, boxes = boxesOf(motion.groups, list.parts)) {
  const places = placesOf(motion, boxes);
  const movers = new Map(motion.groups.flatMap((group) => (group.kind === "carried" ? [] : [[group.id, group] as const])));
  const copies = new Map(motion.groups.flatMap((group) => (group.kind === "carried" ? (group.copies ?? []).map(({ id }) => [id, group.id] as const) : [])));
  /** Where a slide, a turn, a carried thing or a belt went from where it is drawn. */
  const moveOf = (id: string, t: number): Move => places.thing(id, t)?.move ?? places.at(t).get(id)?.move ?? STILL;
  return { motion, places, movers, handOvers: handOversOf(motion, places), moveOf, drawnAs: (id: string) => copies.get(id) ?? id, box: (id: string) => boxes.get(copies.get(id) ?? id) };
}

/** Each `pass` step at which a slide or turn takes a thing or puts it down, and what one has from the start. One that shows it at a station of its own accord counts as neither. */
function handOversOf({ groups, steps }: MotionFile, places: Places): HandOver[] {
  const movers = new Set(groups.flatMap((group: Group) => (group.kind === "carried" ? [] : [group.id])));
  const passes = new Map(steps.flatMap((step) => (step.do === "pass" && step.at === undefined ? [[step.id, step] as const] : [])));
  return [...places.held].flatMap(([thing, held]) =>
    held.flatMap(({ from: t, on, why }, at): HandOver[] => {
      const before = held[at - 1]?.on;
      if (at === 0 && movers.has(on)) return [{ does: "takes", thing, who: on, at: thing, t }];
      if (!passes.has(why ?? "") || on === AWAY) return [];
      // From one slide or turn to another, the one that brings it goes to the other.
      if (before !== undefined && movers.has(before)) return [{ does: "puts", step: why!, thing, who: before, at: on, t }];
      return movers.has(on) ? [{ does: "takes", step: why!, thing, who: on, at: thing, t }] : [];
    }),
  );
}

/**
 * How far a slide or turn is from where it must be at a hand-over in the newer file, or undefined when nobody can
 * say. The middle of the thing is one point of both, of what brings or takes it and of what it stands on or
 * is. Each went with its own drawing, and the two must still meet.
 */
function missedBy(one: HandOver, was: Standing, now: Standing, went: (id: string) => Move | undefined): Missed | undefined {
  const { does, thing, who, at, step, t } = one;
  const again = now.handOvers.find((other) => other.step === step && other.does === does && other.who === who && other.at === at);
  const middle = was.box(thing);
  if (!again || !middle) return undefined;
  const met = movedPoint(was.moveOf(thing, t), boxMiddle(middle));
  /** Where that point of what is called `id` is now. */
  const point = (id: string, drawn: Move | undefined) => drawn && movedPoint(now.moveOf(id, again.t), movedPoint(drawn, movedPoint(undo(was.moveOf(id, t)), met)));
  // On a belt or the ground, a thing stands at a station, or anywhere.
  const station = was.places.stationOf(thing, t);
  const spot = ({ motion }: Standing) => motion.stations.find(({ name }) => name === station)?.at;
  const isPlace = at === GROUND || was.motion.belts.some(({ id }) => id === at);
  const placeWent = isPlace ? (station === undefined ? undefined : shift(minus(spot(now)!, spot(was)!))) : went(now.drawnAs(at));
  const [from, to] = [point(who, went(who)), point(at, placeWent)];
  return from && to && { ...one, t: again.t, from, off: minus(to, from) };
}

/** The step to change so a slide or turn, or what it is mounted on, stops where it must: the one that brings it nearest. None when no one of them alone does. */
function fixOf({ who, t, from: point, off }: Missed, { motion, places, movers, moveOf }: Standing, answered: ReadonlySet<string>): Fix | undefined {
  const chain: Mover[] = [];
  for (let id: string | undefined = who; id !== undefined && movers.has(id) && !chain.some((mover) => mover.id === id); id = movers.get(id)!.on) chain.push(movers.get(id)!);
  // The pin moves what is in a loop, so no step of one of them moves only that one.
  const pinned = new Set(pinLoops(movers, new Set()).loops.flatMap(({ sides }) => sides.flat()));
  const fixes = chain.flatMap((mover): Fix[] => {
    const { id, travel } = mover;
    if (pinned.has(id) || (mover.kind === "turn" && mover.drivenBy)) return [];
    const step = motion.steps.filter((found) => found.do === "move" && found.group === id && places.times.get(found.id)!.start < t).sort((a, b) => places.times.get(a.id)!.start - places.times.get(b.id)!.start).at(-1);
    if (step?.do !== "move" || answered.has(step.id) || places.times.get(step.id)!.end > t + 1e-6) return [];
    const base = mover.on === undefined ? STILL : moveOf(mover.on, t);
    const way = unit(turned(base, unit(mover.axis)));
    let by: number;
    let left: Point;
    if (mover.kind === "slide") {
      by = dot(off, way);
      left = minus(off, [way[0] * by, way[1] * by, way[2] * by]);
    } else {
      const about = movedPoint(base, mover.origin);
      const flat = (to: Point) => { const from = minus(to, about); const up = dot(from, way); return minus(from, [way[0] * up, way[1] * up, way[2] * up]); };
      const must: Point = [point[0] + off[0], point[1] + off[1], point[2] + off[2]];
      const [a, b] = [flat(point), flat(must)];
      by = (Math.atan2(dot(way, cross(a, b)), dot(a, b)) * 180) / Math.PI;
      left = minus(must, movedPoint(turnAbout(way, about, by), point));
      // A turn that comes a little nearer isn't the answer: of an arm all of them must change.
      if (far(left) > NEAR) return [];
    }
    const spins = mover.kind === "turn" && mover.spins;
    const most = spins ? Infinity : travel;
    // A turn is at the same place a whole round further or back.
    if (mover.kind === "turn") by = [by, by + 360, by - 360].find((round) => step.to + round >= -SAME_BY && step.to + round <= most + SAME_BY) ?? by;
    const must = Math.max(Math.min(step.to + by, most), 0);
    // Past its travel it doesn't get there.
    if (Math.abs(must - step.to - by) > SAME_BY || far(left) >= far(off) - NEAR / 2) return [];
    return [{ mover, step: step.id, to: step.to, by: must - step.to, left: far(left) }];
  });
  return fixes.sort((a, b) => a.left - b.left)[0];
}
