import type { PartPair } from "@kinemate/schema";
import { ALIKE, type Leaf, NOISE, type Point, shapesApart } from "./part-tree.ts";

/** A part that stays within this many mm stayed, and so did the side of a box. */
const STAYED = 0.1;
/** The centre of a part drawn anew another way up (see `ALIKE`) can be this many mm off, so it only moved if it went further. The worst real one, a hose, was 0.32 mm off. */
const DRIFTED = 1;
/** Two boxes whose corners are this near, in mm, are in the same place of their part's own coordinates. */
const SAME_PLACE = 0.001;
/** Two sides of a box, or two moments, are equal within this share. */
const EQUAL = 0.005;
/** A part leans to one side of its box when its centre of volume is this share of the side away from the middle. */
const LEANS = 0.001;
const AXES = [0, 1, 2] as const;
type Axis = (typeof AXES)[number];

export const minus = (a: Readonly<Point>, b: Readonly<Point>): Point => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const length = ([x, y, z]: Readonly<Point>) => Math.hypot(x, y, z);
/** Rounded to a thousandth of a mm: past that, a number only says how the computer counted. */
export const tidy = (point: Readonly<Point>) => point.map((value) => Math.round(value * 1000) / 1000 + 0) as Point;
const equal = (a: number, b: number) => Math.abs(a - b) <= EQUAL * Math.max(Math.abs(a), Math.abs(b));

/** What changed on a part, beyond its path, from the older revision to the newer one, whose whole machine went `shift`. */
export function changesOf(old: Leaf, now: Leaf, shift: Point): Pick<PartPair, "moved" | "reshaped"> {
  const [was, is] = [ownFrame(old), ownFrame(now)];
  const off = shapesApart(old.shape, now.shape);
  const mirrored = areMirrored(was, is);
  const reshaped = isReshaped(was, is, off) || mirrored;
  // With other triangles its centre lies a little off. Its box is made without them, but says where it is only while it is the same way up.
  const [otherTriangles, upright] = [off > NOISE, sameWayUp(was, is)];
  const by = reshaped || (otherTriangles && upright) ? boxWent(old, now, shift) : minus(minus(now.center, old.center), shift);
  const far = length(by) > (otherTriangles && !upright ? DRIFTED : STAYED);
  const turned = !reshaped && looksTurned(was, is);
  return {
    ...((far || turned) && { moved: { by: far ? tidy(by) : [0, 0, 0], turned } }),
    ...(reshaped && { reshaped: { off, mirrored } }),
  };
}

/** Whether two shapes whose measures are `off` by so much are two, and not one that was drawn twice. */
function isReshaped(old: OwnFrame, now: OwnFrame, off: number): boolean {
  // Placed another way up, it turned or was drawn anew: then the sides of its own box can be any.
  if (!sameWayUp(old, now)) return off > ALIKE;
  // Drawn in the same place it has the same triangles, to the last digit, so any other number is a change.
  if (boxesApart(old, now) < SAME_PLACE) return off > NOISE;
  return off > ALIKE || AXES.some((axis) => Math.abs(now.size[axis] - old.size[axis]) >= STAYED);
}

/** How far apart the corners of two shapes' boxes are, each in its part's own coordinates. */
const boxesApart = (old: OwnFrame, now: OwnFrame) => Math.max(...[0, 1].map((end) => length(minus(now.leaf.shape.box[end]!, old.leaf.shape.box[end]!))));
const sameWayUp = (old: OwnFrame, now: OwnFrame) => AXES.every((axis) => length(minus(old.ways[axis], now.ways[axis])) < 1e-6);

/**
 * How far a part went whose shape is new, or measured from other triangles: as far as both ends of its
 * box went the same way. Its centre would say that a rail made longer at one end has moved.
 */
function boxWent(old: Leaf, now: Leaf, shift: Point): Point {
  return AXES.map((axis) => {
    const [low, high] = [0, 1].map((end) => now.box[end]![axis] - old.box[end]![axis] - shift[axis]) as [number, number];
    if (low * high <= 0) return 0;
    return Math.abs(low) < Math.abs(high) ? low : high;
  }) as Point;
}

/** A part's shape in its own coordinates, and how the machine turns those. */
type OwnFrame = {
  /** The part's own X, Y and Z, as ways in the machine. */
  ways: [Point, Point, Point];
  /** The sides of its own box. */
  size: Point;
  /** From the middle of that box to its centre of volume. */
  lean: Point;
  leaf: Leaf;
};

function ownFrame(leaf: Leaf): OwnFrame {
  const m = leaf.part.transform;
  const ways = AXES.map((axis) => [m[axis * 4], m[axis * 4 + 1], m[axis * 4 + 2]]) as OwnFrame["ways"];
  const [low, high] = leaf.shape.box;
  const from = minus(leaf.center, [m[12]!, m[13]!, m[14]!]);
  const lean = AXES.map((axis) => dot(ways[axis], from) - (low[axis] + high[axis]) / 2) as Point;
  return { ways, size: minus(high, low), lean, leaf };
}

const dot = (a: Point, b: Point) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * Whether two copies of one shape look turned against each other. Round parts such as rollers, and
 * screws, lie in a drawing at any turn about their own centre line, which nobody sees, so of those only
 * the line itself is looked at. Of any other part, it is the box around it: half a turn that puts the
 * box back on itself can't be told.
 */
function looksTurned(old: OwnFrame, now: OwnFrame): boolean {
  if (sameWayUp(old, now)) return false;
  // Drawn anew in other coordinates of its own, so nothing says how the one lies against the other.
  if (boxesApart(old, now) > STAYED || length(minus(old.lean, now.lean)) > STAYED) return false;
  const [from, to] = [outline(old), outline(now)];
  return !from.every((point) => to.some((other) => length(minus(point, other)) <= STAYED));
}

/** The points that say how a part lies, seen from its centre: the two ends of a round one's centre line, or the corners of its box. */
function outline(frame: OwnFrame): Point[] {
  const line = centreLine(frame);
  const ends = AXES.map((axis) => (line === undefined || line === axis ? [-1, 1] : [0]));
  const at = (sides: number[]) =>
    AXES.map((axis) => AXES.reduce<number>((sum, own) => sum + frame.ways[own][axis] * ((sides[own]! * frame.size[own]) / 2 - frame.lean[own]), 0)) as Point;
  return ends[0]!.flatMap((x) => ends[1]!.flatMap((y) => ends[2]!.map((z) => at([x, y, z]))));
}

/**
 * Which of its own axes a round part is round about, or undefined for any other part. Round means:
 * the two sides across are equal, the volume spreads the same way across, and no more of it lies far
 * out than a round part can have there, which a square post always has. A screw is round enough by
 * being one: nobody asks how its hexagon lies.
 */
function centreLine({ size, lean, leaf }: OwnFrame): Axis | undefined {
  const { volume, moments, fastener } = leaf.shape;
  const across = (axis: Axis) => AXES.filter((other) => other !== axis) as [Axis, Axis];
  const uneven = (axis: Axis) => Math.abs(Math.log(size[across(axis)[0]] / size[across(axis)[1]]));
  const axis = AXES.reduce((best, other) => (uneven(other) < uneven(best) ? other : best));
  const about = [equal(moments[1], moments[2]) && moments[0], equal(moments[0], moments[1]) && moments[2]].filter((moment) => moment !== false);
  if (about.length === 0 || across(axis).some((side) => Math.abs(lean[side]) > EQUAL * size[side])) return undefined;
  if (fastener) return axis;
  const [side, other] = across(axis).map((at) => size[at]) as [number, number];
  const wide = Math.max(side, other) ** 2;
  // The most a round part of this volume can have: all of it in a ring at the very outside.
  const most = volume * wide * (1 / 4 - volume / (2 * Math.PI * wide * size[axis]));
  return equal(side, other) && about.some((moment) => moment <= most * (1 + EQUAL)) ? axis : undefined;
}

/** Whether two shapes with the same measures are mirror images, such as a left-hand and a right-hand bracket. */
function areMirrored(old: OwnFrame, now: OwnFrame): boolean {
  const sizes = [old, now].map(({ size }) => size.toSorted((a, b) => a - b)) as [Point, Point];
  return AXES.every((axis) => equal(sizes[0][axis], sizes[1][axis])) && handOf(old) * handOf(now) < 0;
}

/**
 * 1 or -1 for a part with a left and a right hand, by the corner of its box its volume leans to, which
 * no turn changes but a mirror does. 0 when it leans to no corner, or when two sides are equal: then
 * the measures don't say.
 */
function handOf({ ways, size, lean }: OwnFrame): number {
  const [small, middle, big] = AXES.toSorted((a, b) => size[a] - size[b]) as [Axis, Axis, Axis];
  if (equal(size[small], size[middle]) || equal(size[middle], size[big])) return 0;
  if (AXES.some((axis) => Math.abs(lean[axis]) < LEANS * size[axis])) return 0;
  const [x, y, z] = ways;
  const drawnMirrored = dot(x, [y[1] * z[2] - y[2] * z[1], y[2] * z[0] - y[0] * z[2], y[0] * z[1] - y[1] * z[0]]);
  const order = (small - middle) * (middle - big) * (big - small);
  return Math.sign(lean[0] * lean[1] * lean[2] * order * drawnMirrored);
}
