import { type Belt, boxMiddle, type DrawnBox, type Group, type Part, type Up } from "@kinemate/schema";
import { after, cross, dot, isStill, jointMove, minus, type Move, movedPoint, type Point, shift, turned, undo, unit } from "@kinemate/schema/moves";
import { placesOf } from "./pair-up.ts";
import { agree, alongTravel, axisAfter, boxAfter, boxOf, corners, type Fate, follows, isMirror, type Mover, NEAR, placeOn, turns, waysOf } from "./part-fates.ts";
import { length } from "./part-pose.ts";
import { equalShapes, type PartList } from "./part-tree.ts";

// How a thing that moves, and what holds it, came to lie as the newer file draws them.
//
// A part list only says where each part lies. A block looks the same after half a turn, so no part alone
// says that its unit was turned or mirrored. And a slide that is only drawn elsewhere on its rail moved
// just as one does whose whole unit went that way. So every simple story is tried of how all of a unit's
// parts came to lie where they are:
//
// - what holds the thing went one way, as the machine or some of its parts did, or it was turned or mirrored;
// - and the thing stands on it where it stood, elsewhere on its travel, or off its travel.
//
// A story costs one for each thing a designer must have done for it: one for every part it doesn't
// explain, one for a turn or a mirror, one when what holds the thing left the rest of its sub-assembly
// behind, and one when the thing is drawn elsewhere on its travel, or two when it is off it. Another
// sub-assembly of the machine counts as one part, or a big one that went the same way by chance would say
// more than the unit itself. The cheapest story counts. When several cost the least, a part list can't tell
// which one is true, and what they don't agree on is a question.
//
// A turn or a mirror changes the way a thing goes, so the parts must say that there was one. One that explains
// no more than the thing going straight to its place, with all that went along, is no story. And one that turns
// the way round, but that no part looks like, never costs less than a story that keeps the way and explains as
// much: then the way stays, and is asked.

/** One way a thing can have come to lie where it is now. */
export type Story = {
  /** Where what holds it went, and where the thing itself went. */
  frame: Move;
  drawn: Move;
  /** The way it goes now, for one that goes some way. */
  axis?: Mover["axis"];
  cost: number;
  /** What of that is for a turn or a mirror, and what for the parts it doesn't explain. */
  turn: number;
  left: number;
  /** Where it stands on what holds it. */
  stands: (typeof STANDS)[number];
  /** Its unit was turned or mirrored, or it stands on the other side of what holds it, and no part of it looks so. */
  unseen: boolean;
};
/** Of stories that cost the same, those that change the way the thing goes with no part to show it come last. Of the others the one that asks where the thing stands is first, and then the one with less of a turn. */
const STANDS = ["elsewhere", "same", "off"] as const;
const COST = { same: 0, elsewhere: 1, off: 2 } as const;
/** So many different places of parts are tried at most. */
const TRIED = 20;

/** Whether a move takes a part to its place: its middle, and with `fits` its look too. */
export type Fits = { isAt: (way: Move, fate: Fate) => boolean; fits: (way: Move, fate: Fate) => boolean };

/** Makes `Fits` for two part lists. Copies of one part stand in for each other: nobody can tell which one went where. */
export function fitting({ shapes }: PartList, newer: PartList): Fits {
  const equal = equalShapes(newer);
  const looks = ({ shape }: Part) => `${equal.get(shape)}`;
  const copiesAt = placesOf(newer.parts.map((part) => ({ contents: looks(part), center: part.center, box: part.box })));
  const isScrew = ({ shape }: Part) => shapes[shape]!.fastener !== null;
  const isAt = (way: Move, fate: Fate) => near(movedPoint(way, fate.old.center), middleNow(fate));
  /** Whether it looks as `way` turned it. Nobody sees how a screw or another round part lies about its own line. */
  const looksSo = (way: Move, { old, now, pair, went }: Fate) => {
    if (isScrew(old)) return true;
    if (isQuarter(way)) return sameBox(boxAfter(way, old.box), now!.box);
    return !pair?.moved?.turned || corners(old.box).every((corner) => corners(old.box).some((other) => near(movedPoint(way, corner), movedPoint(went, other))));
  };
  const copyFits = (way: Move, { old, now }: Fate) =>
    copiesAt({ contents: looks(now!), center: [...movedPoint(way, old.center)] }, [0, 0, 0]).some(({ box }) => isScrew(old) || (isQuarter(way) && sameBox(boxAfter(way, old.box), box)));
  return { isAt, fits: (way, fate) => (isAt(way, fate) && (isNew(fate) || looksSo(way, fate))) || copyFits(way, fate) };
}

/** Whether it has a new shape, and not only the mirror image of its old one. */
const isNew = ({ pair }: Fate) => pair?.reshaped !== undefined && !pair.reshaped.mirrored;
/** Where the middle of an old part is now. Of one with a new shape only its box says how far it went. */
const middleNow = (fate: Fate) => (isNew(fate) ? movedPoint(fate.went, fate.old.center) : fate.now!.center);
const near = (a: Point, b: Point) => Math.hypot(...minus(a, b)) <= NEAR;
const sameBox = (a: DrawnBox, b: DrawnBox) => near(a[0], b[0]) && near(a[1], b[1]);
/** Whether a move turns by quarters only, or mirrors so: that puts a box on a box again. */
const isQuarter = (move: Move) => move.every((value, at) => at % 4 === 3 || Math.abs(value - Math.round(value)) < 1e-6);

/** What the stories of one thing are about. */
type Unit = {
  thing: Belt | Group;
  /** What became of its own parts, and of what holds it. */
  own: readonly Fate[];
  around: readonly Fate[];
  /** What became of the other fixed parts of its unit, and whether that is a sub-assembly of its own (`whole`). The rest of a machine says nothing by staying where it was. */
  beyond: readonly Fate[];
  whole: boolean;
  /** Where what holds it went when nothing else says so: with the machine, or with what it is mounted on. */
  held: Move;
  /** The box around its own parts as they were. */
  box: DrawnBox;
  up: Up;
};

/** Every story of a unit that at least one of its parts bears out, the likeliest first. */
export function storiesOf({ thing, own, around, beyond, whole, held, box, up }: Unit, { isAt, fits }: Fits): Story[] {
  const joint: Mover | undefined = "surface" in thing || thing.kind === "carried" ? undefined : thing;
  const goes = "surface" in thing ? { axis: thing.direction } : joint;
  /** Whether nothing was done to it: it went as `held`, and is no mirror image now. */
  const isLeft = (fate: Fate) => follows(fate, held) && !fate.pair?.reshaped?.mirrored;
  /** The big sub-assembly of the machine a part is in. */
  const placeIn = ({ old }: Fate) => old.path.split("/", 2).join("/");
  const near = new Set(around.map(placeIn));
  // Each part beyond counts by itself. But the rest of its unit that was left where it was is one thing, and so is another sub-assembly of the machine, whatever was done to it.
  const done = [...Map.groupBy(beyond.filter((fate) => whole || !isLeft(fate)), (fate) => (isLeft(fate) ? "" : whole || near.has(placeIn(fate)) ? fate.old.path : placeIn(fate))).values()];
  const moved = beyond.filter((fate) => !isLeft(fate));
  const stories: Story[] = [];
  /** Which parts a move took to their places. Many stories share one. */
  const explained = new Map<string, Map<Fate, boolean>>();
  const explainedBy = (way: Move) => {
    const key = keyOf(way);
    const known = explained.get(key) ?? new Map<Fate, boolean>();
    explained.set(key, known);
    return (fate: Fate) => {
      const isSo = known.get(fate) ?? fits(way, fate);
      known.set(fate, isSo);
      return isSo;
    };
  };
  const least = () => Math.min(...stories.map(({ cost }) => cost));

  const standsOn = (frame: Move, drawn: Move): Story["stands"] => {
    if (!joint || agree(frame, drawn, corners(box))) return "same";
    const went = alongTravel(joint, after(undo(frame), drawn), box);
    if (!went || !agree(after(frame, jointMove({ ...joint, modelledAt: 0 }, went.by)), drawn, corners(box))) return "off";
    const to = placeOn(joint, joint.modelledAt + went.by, went.mm);
    return to >= 0 && to <= joint.travel ? "elsewhere" : "off";
  };
  /** Whether a story explains a fixed part: what went along with the thing rides on it. */
  const fixedSo = (frame: Move, drawn: Move) => {
    const [stood, goesAlong] = [explainedBy(frame), explainedBy(drawn)];
    return (fate: Fate) => stood(fate) || goesAlong(fate);
  };
  /** How many parts a story doesn't explain. */
  const leaves = (frame: Move, drawn: Move) => {
    const isFixedSo = fixedSo(frame, drawn);
    return [...own.map(explainedBy(drawn)), ...around.map(isFixedSo), ...done.map((together) => together.every(isFixedSo))].filter((so) => !so).length;
  };
  const ownWays = waysOf(own).slice(0, TRIED);
  const isTurned = (way: Move) => turns(after(undo(held), way));
  /** What is left when the thing went straight to its place, with all that went along. */
  const straight = Math.min(...ownWays.filter((way) => !isTurned(way)).map((way) => leaves(way, way)));
  const tell = (frame: Move, drawn: Move, turn: number) => {
    const goesAlong = explainedBy(drawn);
    // Its own parts are all there is to say how a thing lies that nothing holds.
    if (!own.some((fate) => (around.length > 0 ? isAt(drawn, fate) : goesAlong(fate)))) return;
    const left = leaves(frame, drawn);
    if (turn > 0 && left >= straight) return;
    const stands = standsOn(frame, drawn);
    const isFixedSo = fixedSo(frame, drawn);
    const shows = ({ pair }: Fate) => pair?.moved?.turned || pair?.reshaped?.mirrored;
    const shown = own.some((fate) => shows(fate) && goesAlong(fate)) || [...around, ...moved].some((fate) => shows(fate) && isFixedSo(fate));
    stories.push({ frame, drawn, ...(goes && { axis: axisAfter(goes, drawn) }), cost: turn + COST[stands] + left, turn, left, stands, unseen: turn > 0 && !shown });
  };

  /** Where some parts were and are, and the middle of them all: two equal parts may have changed places. */
  const pairs = (fates: readonly Fate[]) => {
    const all = fates.slice(0, TRIED).map((fate) => [fate.old.center, middleNow(fate)] as const);
    return all.length > 1 ? [...all, [middleOf(all.map(([was]) => was)), middleOf(all.map(([, is]) => is))] as const] : all;
  };
  /** Where the thing went when it stands on `frame` where one of its parts says, elsewhere on its travel. */
  const along = (frame: Move) =>
    joint ? distinct(pairs(own).map(([was, is]) => after(frame, jointMove({ ...joint, modelledAt: 0 }, travelled(joint, was, movedPoint(undo(frame), is)))))) : [];

  // Something fixed that went along says that the thing went with what holds it.
  // Of two moves that say as much its own comes first: one of a part with a new shape is only as exact as its box.
  const frames = joint && around.length === 0 ? [held] : distinct([held, ...ownWays, ...waysOf([...around, ...moved]).slice(0, TRIED)]).filter((way) => (around.length === 0 ? own : around).some((fate) => isAt(way, fate)));
  for (const frame of frames) {
    const turn = isTurned(frame) ? 1 : 0;
    for (const drawn of joint ? distinct([frame, ...ownWays, ...along(frame)]) : [frame]) tell(frame, drawn, turn);
    if (least() === 0) return stories.filter(({ cost }) => cost === 0);
  }
  const holds = pairs(around.length > 0 ? around : own);
  for (const { way, cost } of quarterTurns(up)) {
    if (cost > least()) continue;
    const there = after(way, held);
    for (const frame of distinct(holds.map(([was, is]) => after(shift(minus(is, movedPoint(there, was))), there)))) {
      if (around.length > 0 && !around.some((fate) => isAt(frame, fate))) continue;
      for (const drawn of cost < least() ? distinct([frame, ...along(frame)]) : [frame]) tell(frame, drawn, cost);
    }
  }
  /** Whether a turn or a mirror that no part looks like changes the way the thing goes. */
  const flips = ({ turn, unseen, axis }: Story) => turn > 0 && unseen && goes !== undefined && length(minus(axis!, axisAfter(goes, held))) > 1e-5;
  const keepers = stories.filter((story) => !flips(story));
  const kept = Math.min(...keepers.map(({ cost }) => cost));
  for (const story of stories) if (flips(story) && keepers.some(({ left }) => left <= story.left)) story.cost = Math.max(story.cost, kept);
  if (joint?.kind === "slide") stories.unshift(...stories.flatMap((story) => otherSide(story, unit(joint.axis), boxMiddle(box), around) ?? []));
  return stories.sort((a, b) => a.cost - b.cost || Number(flips(a)) - Number(flips(b)) || STANDS.indexOf(a.stands) - STANDS.indexOf(b.stands) || a.turn - b.turn);
}

/** The same story of a slide off its travel, but going the other way: it stands about as far on the other side of what holds it, as a jaw of a gripper does that changed places with the other one. */
function otherSide(story: Story, axis: Point, middle: Point, around: readonly Fate[]): Story | undefined {
  if (story.stands !== "off" || around.length === 0) return undefined;
  const by = dot(minus(movedPoint(after(undo(story.frame), story.drawn), middle), middle), axis);
  const was = dot(minus(middle, boxMiddle(boxOf(around.map(({ old }) => old)))), axis);
  if (Math.abs(was + was + by) * 2 > Math.abs(by)) return undefined;
  const [x, y, z] = story.axis!;
  return { ...story, frame: story.drawn, axis: [-x + 0, -y + 0, -z + 0], stands: "same", unseen: true };
}

const middleOf = (points: readonly Point[]) => [0, 1, 2].map((axis) => points.reduce((sum, point) => sum + point[axis]!, 0) / points.length) as unknown as Point;
const distinct = (moves: readonly Move[]): Move[] => [...new Map(moves.map((move) => [keyOf(move), move])).values()];
const keyOf = (move: Move) => move.map((value) => Math.round(value * 1000)).join(" ");

/** How far a slide or turn went that took a point from `was` to `is`, in mm or degrees. */
function travelled(joint: Mover, was: Point, is: Point): number {
  const axis = unit(joint.axis);
  if (joint.kind === "slide") return dot(minus(is, was), axis);
  const across = (point: Point) => { const from = minus(point, joint.origin); const up = dot(from, axis); return minus(from, [axis[0] * up, axis[1] * up, axis[2] * up]); };
  const [a, b] = [across(was), across(is)];
  return (Math.atan2(dot(axis, cross(a, b)), dot(a, b)) * 180) / Math.PI;
}

/**
 * The 47 ways to turn or mirror a box onto its own axes, and what each costs: one for a turn that keeps `up`
 * up and for a mirror from side to side, and two for the rest, which are two of those or lay a unit on its side.
 */
function quarterTurns(up: Up): { way: Move; cost: number }[] {
  const orders = [[0, 1, 2], [1, 2, 0], [2, 0, 1], [0, 2, 1], [2, 1, 0], [1, 0, 2]];
  const ways = orders.flatMap((order) => [1, -1].flatMap((x) => [1, -1].flatMap((y) => [1, -1].map((z): Move => order.flatMap((column, row) => [0, 1, 2, 3].map((at) => (at === column ? [x, y, z][row]! : 0)))))));
  const height = up === "z" ? 10 : 5;
  const isEasy = (way: Move) => way[height] === 1 && (!isMirror(way) || (way[0] !== 0 && way[5] !== 0 && way[10] !== 0));
  // The turns before the mirrors, as a unit is turned round more often.
  return ways.filter((way) => !isStill(way)).map((way) => ({ way, cost: isEasy(way) ? 1 : 2 })).sort((a, b) => a.cost - b.cost || Number(isMirror(a.way)) - Number(isMirror(b.way)));
}
