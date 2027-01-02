import type { ConceptIdea, ConceptView } from "@kinemate/schema";
import { angleText } from "../angle.ts";
import { EYES, type Flat, hullOf, ringOf } from "../flat.ts";
import { loopsOf } from "../linked.ts";
import { add, direction, dot, type Matrix, point, type Vec } from "../matrix.ts";
import { type Bounds, fitIn, NOTHING, round, together, wordsIn } from "../room.ts";
import { type Body, type Mechanism, mechanismOf, type Mover, type Round } from "./mechanism.ts";
import { atRest, type Play, posesOf, type Stand } from "./stand.ts";

// The idea as a sketch in one or two views, with the plain signs of a mechanism: ground, pivot, slide, cylinder, motor, belt, screw,
// gears, grip. First where everything stands on a screen (`frameOf`), which stays as it is while it moves, then what to draw at one
// moment (`drawn`). The page only turns this into lines.

/** What a line or a shape of the sketch is, which says how it is drawn. */
export type Kind = "ground" | "fixed" | "place" | "moving" | "product" | "fine" | "filled" | "way" | "centre";
export type Stroke = { kind: Kind; body: string | null; d: string };
export type Word = { at: Flat; text: string; kind: "name" | "size" | "sign"; side: "middle" | "start" | "end"; joint?: string };
export type Drawn = { strokes: Stroke[]; words: Word[] };
/** A view on the screen: its scale, and where a spot of the machine stands in it. */
export type Frame = { view: ConceptView; scale: number; at: (spot: Vec) => Flat; /** How a small way in the machine goes on the screen. */ way: (way: Vec) => Flat; /** The floor's line, in a view that stands. */ floor: { from: number; to: number; y: number } | null; /** Where its name starts. */ title: Flat };

const n = (value: number) => Number(value.toFixed(2));
const line = (...points: readonly Flat[]) => `M${points.map(([x, y]) => `${n(x)} ${n(y)}`).join("L")}`;
const closed = (...points: readonly Flat[]) => `${line(...points)}Z`;
const circle = ([x, y]: Flat, r: number) => `M${n(x - r)} ${n(y)}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
const plus = ([x, y]: Flat, [u, v]: Flat, by = 1): Flat => [x + u * by, y + v * by];
const long = ([x, y]: Flat) => Math.hypot(x, y);
const unitOf = (way: Flat): Flat => (long(way) < 1e-9 ? [1, 0] : [way[0] / long(way), way[1] / long(way)]);
const square = ([x, y]: Flat): Flat => [-y, x];

/** How far the floor goes on past what stands on it, the room of a view's name over it, and between two views, in pixels. */
const [PAST, NAME, BESIDE, UNDER] = [28, 24, 56, 28];

/** What all that the mechanism goes through takes in one view, in mm from its 0, with the floor in a view that stands. */
function extentOf(view: ConceptView, spots: readonly Vec[]): Bounds {
  const { right, up } = EYES[view];
  const all = round(spots.map((spot): Flat => [dot(spot, right), dot(spot, up)]));
  return view === "top" ? all : together(all, { from: [all.from[0], 0], to: [all.from[0], 0] });
}
const frameAt = (view: ConceptView, extent: Bounds, scale: number, x0: number, y0: number, title: Flat): Frame => {
  const { right, up } = EYES[view];
  return {
    ...{ view, scale, title },
    at: (spot) => [x0 + dot(spot, right) * scale, y0 - dot(spot, up) * scale],
    way: (way) => [dot(way, right) * scale, -dot(way, up) * scale],
    floor: view === "top" ? null : { from: x0 + extent.from[0] * scale - PAST, to: x0 + extent.to[0] * scale + PAST, y: y0 },
  };
};

/** How far the signs, the sizes and the names stand out of the lines at each side, in pixels: the same at any scale, or nearly. */
type Out = { left: number; right: number; top: number; bottom: number };
function outOf(mechanism: Mechanism, view: ConceptView, extent: Bounds, scale: number, stands: readonly Stand[], plain: boolean): Out {
  const frame = frameAt(view, extent, scale, 0, 0, [0, 0]);
  const { from, to } = stands.reduce((all, stand) => together(all, takenBy(drawn(mechanism, frame, stand, plain ? null : WORDS))), NOTHING);
  const past = (by: number) => Math.max(0, by);
  return { left: past(extent.from[0] * scale - from[0]), right: past(to[0] - extent.to[0] * scale), top: past(-extent.to[1] * scale - from[1]), bottom: past(to[1] + extent.from[1] * scale) };
}
/** Near enough to what the page writes. */
const WORDS = { degrees: angleText, mm: (value: number) => `${Math.round(value)} mm` };

/** The room that what is drawn takes: its lines are made of straight ones and whole circles (`line`, `circle`). */
export function takenBy({ strokes, words }: Drawn): Bounds {
  let all = NOTHING;
  for (const { d } of strokes) {
    for (const [, x, y] of d.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)(?!a|[\d.])/g)) all = together(all, round([[Number(x), Number(y)]]));
    for (const [, x, y, r] of d.matchAll(/M(-?[\d.]+) (-?[\d.]+)a([\d.]+) /g)) all = together(all, round([[Number(x) + Number(r), Number(y)]], Number(r)));
  }
  return words.reduce((sum, { at, text, side }) => together(sum, wordsIn(at, text, side)), all);
}

/**
 * Places the views of an idea in the middle of `width` x `height` pixels, all in one scale, as big as the air round them lets them be: beside each other, or one under
 * the other. What it goes through counts, and its floor, its signs and its names too.
 */
export function frameOf(mechanism: Mechanism, play: Play, { width, height, plain = false }: { width: number; height: number; /** A small picture: without words. */ plain?: boolean }): Frame[] {
  const spots = spotsOf(mechanism, play);
  const views = mechanism.views.map((view) => ({ view, extent: extentOf(view, spots) }));
  const stands = [atRest(mechanism), ...endsOfJoints(mechanism), ...(play.seconds > 0 ? [0.25, 0.5, 0.75].map((share) => play.at(play.seconds * share)) : [])];
  const name = !plain && views.length > 1 ? NAME : 0;
  const long = ({ from, to }: Bounds, i: 0 | 1) => Math.max(1, to[i] - from[i]);
  const both = new Set(mechanism.views);

  const placed = (stacked: boolean) => {
    // Two views that share a way, such as the height, keep to one line.
    const shared = stacked ? both.has("front") && both.has("top") : both.has("front") && both.has("side");
    const lay = (scale: number, outs: readonly Out[]) => {
      const blocks = views.map(({ extent }, k) => ({ out: outs[k]!, wide: long(extent, 0) * scale + outs[k]!.left + outs[k]!.right, high: long(extent, 1) * scale + outs[k]!.top + outs[k]!.bottom }));
      const most = stacked ? Math.max(...blocks.map(({ wide }) => wide)) : Math.max(...blocks.map(({ high }) => high));
      let from = 0;
      const places = blocks.map(({ wide, high }) => {
        const at: Flat = stacked ? [(most - wide) / 2, from + name] : [from, name + (most - high) / 2];
        from += stacked ? name + high + UNDER : wide + BESIDE;
        return at;
      });
      const end = from - (stacked ? UNDER : BESIDE);
      return { places, box: { from: [0, 0], to: stacked ? [most, end] : [end, name + most] } satisfies Bounds };
    };
    let outs: Out[] = views.map(() => ({ left: PAST, right: PAST, top: 0, bottom: 8 }));
    const fitted = () => fitIn({ width, height }, (scale) => lay(scale, outs).box, 1);
    for (let k = 0; k < 2; k++) {
      const { scale } = fitted();
      outs = views.map(({ view, extent }) => outOf(mechanism, view, extent, scale, stands, plain));
      if (shared) {
        const most = (side: keyof Out) => Math.max(...outs.map((out) => out[side]));
        const same = stacked ? { left: most("left"), right: most("right") } : { top: most("top"), bottom: most("bottom") };
        outs = outs.map((out) => ({ ...out, ...same }));
      }
    }
    const { scale, by } = fitted();
    return { scale, by, outs, places: lay(scale, outs).places };
  };
  const [beside, under] = [placed(false), views.length > 1 ? placed(true) : null];
  const stacked = !!under && under.scale > beside.scale;
  const { scale, by, outs, places } = stacked ? under : beside;
  return views.map(({ view, extent }, k) => {
    const [x, y] = [by[0] + places[k]![0], by[1] + places[k]![1]];
    return frameAt(view, extent, scale, x + outs[k]!.left - extent.from[0] * scale, y + outs[k]!.top + extent.to[1] * scale, [x, stacked ? y - 10 : by[1] + 10]);
  });
}
/** The mechanism with each joint at each end of its way. */
const endsOfJoints = (mechanism: Mechanism, shares: readonly number[] = [1]): Stand[] => {
  const rest = atRest(mechanism);
  return mechanism.joints.flatMap((joint) => (joint.drive ? [joint.from, joint.to].flatMap((end) => shares.map((share) => ({ ...rest, values: { ...rest.values, [joint.id]: end * share } }))) : []));
};

/** Every corner and end of the sketch at rest, at the ends of each joint and through the cycle. */
function spotsOf(mechanism: Mechanism, play: Play): Vec[] {
  const stands: Stand[] = [atRest(mechanism), ...endsOfJoints(mechanism, [0.5, 1]), ...(play.seconds > 0 ? Array.from({ length: 24 }, (_, k) => play.at((play.seconds * (k + 1)) / 24)) : [])];
  return stands.flatMap((stand) => {
    const poses = posesOf(mechanism, stand);
    return mechanism.bodies.flatMap((body) => endsOf(body).map((spot) => point(poses.get(body.id)!, spot)));
  });
}
const cornersOf = ({ from, to }: Body["boxes"][number]): Vec[] => [0, 1, 2, 3, 4, 5, 6, 7].map((k) => [k & 1 ? to[0] : from[0], k & 2 ? to[1] : from[1], k & 4 ? to[2] : from[2]]);
/** The two ends of a round, each with this many spots on its edge. */
const edgesOf = ({ at, axis, r, long }: Round, spots: number): Vec[] => (long > 0 ? [0, long] : [0]).flatMap((far) => ringOf(add(at, axis, far), axis, r, spots));
const endsOf = (body: Body): Vec[] => [...body.boxes.flatMap(cornersOf), ...body.rounds.flatMap((one) => edgesOf(one, 24)), ...body.lines.flat()];

const KINDS: Record<Body["kind"], Kind> = { frame: "fixed", place: "place", moves: "moving", product: "product" };
/** Which comes first on the paper: what stands still, then what moves, then the product. */
const ORDER: Body["kind"][] = ["frame", "place", "moves", "product"];

/** Everything to draw in one view with the mechanism as it stands. `words` off: only the lines, for a small picture. */
export function drawn(mechanism: Mechanism, frame: Frame, stand: Stand, words: { degrees: (value: number) => string; mm: (value: number) => string } | null): Drawn {
  const poses = posesOf(mechanism, stand);
  const out: Drawn = { strokes: [], words: [] };
  const draw = (kind: Kind, body: string | null, d: string) => out.strokes.push({ kind, body, d });
  const say = (word: Word) => words && out.words.push(word);
  const on = (pose: Matrix | undefined, spot: Vec) => frame.at(pose ? point(pose, spot) : spot);
  const bodies = [...mechanism.bodies].sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
  const byJoint = new Map(mechanism.joints.map((joint) => [joint.id, joint]));
  const poseOn = (joint: Mover) => (joint.on ? poses.get(byJoint.get(joint.on)!.body) : undefined);

  if (frame.floor !== null) {
    const { from: x0, to: x1, y } = frame.floor;
    draw("ground", null, line([x0, y], [x1, y]));
    draw("fine", null, Array.from({ length: Math.floor((x1 - x0) / 12) }, (_, k) => line([x0 + 12 * k + 8, y], [x0 + 12 * k + 1, y + 7])).join(""));
  }
  for (const body of bodies) {
    const pose = poses.get(body.id)!;
    for (const box of body.boxes) draw(KINDS[body.kind], body.id, closed(...hullOf(cornersOf(box).map((corner) => on(pose, corner)))));
    for (const one of body.rounds) {
      // Looked at along its axis it is a true circle, and from anywhere else what its two ends span.
      const seenOn = Math.abs(dot(direction(pose, one.axis), EYES[frame.view].eye)) > 0.9999;
      draw(KINDS[body.kind], body.id, seenOn ? circle(on(pose, one.at), n(one.r * frame.scale)) : closed(...hullOf(edgesOf(one, 144).map((spot) => on(pose, spot)))));
    }
    for (const points of body.lines) draw(KINDS[body.kind], body.id, line(...points.map((spot) => on(pose, spot))));
    if (body.grip) grip(body, pose);
  }
  for (const joint of mechanism.joints) {
    if (joint.drive) drive(joint);
    sign(joint);
    if (joint.pin) pivot(on(poses.get(joint.body), joint.pin.at), false, joint.body);
  }
  if (words) {
    for (const joint of mechanism.joints) if (joint.drive) travel(joint);
    for (const body of bodies) if (body.kind === "place") name(body);
  }
  return out;

  function name(body: Body) {
    const spots = endsOf(body).map((spot) => on(poses.get(body.id), spot));
    const middle = (Math.min(...spots.map(([x]) => x)) + Math.max(...spots.map(([x]) => x))) / 2;
    const low = Math.max(...spots.map(([, y]) => y));
    say({ at: [middle, Math.max(low, frame.floor?.y ?? -Infinity) + 20], text: body.name, kind: "name", side: "middle" });
  }
  /** A pivot: a ring, on the ground with its triangle when it turns on what stands still. */
  function pivot([x, y]: Flat, fixed: boolean, body: string) {
    if (fixed && frame.view !== "top") {
      draw("fixed", null, closed([x, y], [x - 9, y + 15], [x + 9, y + 15]));
      draw("fine", null, [-8, -2, 4].map((by) => line([x + by + 4, y + 15], [x + by, y + 20])).join(""));
    }
    draw("moving", body, circle([x, y], 4.5));
    draw("filled", body, circle([x, y], 1.5));
  }
  function sign(joint: Mover) {
    const base = poseOn(joint);
    const axis = base ? direction(base, joint.axis) : joint.axis;
    const seenOn = Math.abs(dot(axis, EYES[frame.view].eye)) > 0.99;
    const along = unitOf(frame.way(axis));
    if (joint.kind === "turn") {
      const at = on(base, joint.at);
      if (seenOn) pivot(at, !joint.on && !joint.drive?.by.match(/motor|hand/), joint.body);
      else {
        // A bearing seen from the side: two short pads beside the axis.
        const across = square(along);
        for (const by of [-7, 7]) draw("filled", joint.body, closed(...corners(plus(at, across, by), along, 7, 2)));
        draw("centre", joint.body, line(plus(at, along, -22), plus(at, along, 22)));
      }
    } else if (seenOn) {
      const at = on(poses.get(joint.body), joint.at);
      draw("moving", joint.body, closed(...corners(at, [1, 0], 8, 8)));
      draw("filled", joint.body, circle(at, 1.5));
    } else {
      // The guide as a thin line over its whole way, with a shoe on each side of it that goes along.
      const at = on(poses.get(joint.body), joint.at);
      const across = square(along);
      const [a, b] = rangeOfJoint(mechanism, joint).map((by) => on(base, add(joint.at, joint.axis, by)));
      draw("fine", null, line(plus(a!, along, -14), plus(b!, along, 14)));
      for (const by of [-5, 5]) draw("filled", joint.body, closed(...corners(plus(at, across, by), along, 9, 1.75)));
    }
  }
  function drive(joint: Mover) {
    const { by, from, to } = joint.drive!;
    const base = poseOn(joint);
    const moves = poses.get(joint.body);
    if (by === "cylinder" && from && to) return cylinder(on(base, from), on(moves, to), joint);
    if ((by === "belt" || by === "screw" || by === "rack") && from && to) {
      const [a, b] = [on(base, from), on(base, to)];
      const along = unitOf([b[0] - a[0], b[1] - a[1]]);
      const across = square(along);
      const far = long([b[0] - a[0], b[1] - a[1]]);
      if (by === "belt") {
        for (const end of [a, b]) draw("fixed", null, circle(end, 7));
        for (const side of [-7, 7]) draw("fixed", null, line(plus(a, across, side), plus(b, across, side)));
      } else {
        // The thread, or the teeth, as a zigzag.
        const turns = Math.max(2, Math.round(far / 8));
        draw("fixed", null, line(a, b));
        draw("fine", null, line(...Array.from({ length: turns + 1 }, (_, k) => plus(plus(a, along, (far * k) / turns), across, by === "rack" ? (k % 2 ? 5 : 0) : k % 2 ? 4 : -4))));
      }
      return motor(plus(a, along, -19), "M");
    }
    const at = on(base, joint.at);
    if (by === "motor" || by === "belt" || by === "screw" || by === "rack" || by === "gears") {
      const axis = base ? direction(base, joint.axis) : joint.axis;
      const seenOn = Math.abs(dot(axis, EYES[frame.view].eye)) > 0.99;
      const along = unitOf(frame.way(axis));
      // Beside what it drives, at the end that stands on something.
      const beside: Flat = seenOn ? plus(at, [-15, 15]) : plus(at, along, -26);
      if (seenOn) draw("fixed", null, line(at, plus(at, [-8, 8])));
      return motor(beside, "M");
    }
    if (by === "hand") {
      draw("fixed", joint.body, line(at, plus(at, [0, 18])));
      draw("fixed", joint.body, line(plus(at, [0, 18]), plus(at, [12, 18])));
      draw("filled", joint.body, circle(plus(at, [12, 18]), 2.5));
    }
    if (by === "weight") draw("filled", joint.body, closed(...corners(plus(at, [0, 14]), [1, 0], 7, 5)));
    if (by === "spring" && from && to) {
      const [a, b] = [on(base, from), on(moves, to)];
      const along = unitOf([b[0] - a[0], b[1] - a[1]]);
      const far = long([b[0] - a[0], b[1] - a[1]]);
      draw("fixed", joint.body, line(a, ...Array.from({ length: 9 }, (_, k) => plus(plus(a, along, (far * (k + 1)) / 10), square(along), k % 2 ? 6 : -6)), b));
    }
  }
  function motor(at: Flat, text: string) {
    draw("fixed", null, circle(at, 10));
    say({ at, text, kind: "sign", side: "middle" });
  }
  /** Its barrel from the fixed end, and its rod to the moving one. Seen from its end it is two rings. */
  function cylinder(a: Flat, b: Flat, joint: Mover) {
    const way: Flat = [b[0] - a[0], b[1] - a[1]];
    const far = long(way);
    if (far < 6) {
      draw("fixed", joint.body, circle(a, 9));
      return draw("moving", joint.body, circle(a, 3.5));
    }
    const least = shortest(mechanism, joint) * frame.scale * (far / Math.max(1e-6, lengthNow(joint) * frame.scale));
    const along = unitOf(way);
    const barrel = Math.max(8, Math.min(far - 4, least * 0.86));
    const wide = Math.max(5, Math.min(9, barrel / 4));
    const across = square(along);
    draw("fixed", null, closed(...corners(plus(a, along, barrel / 2), along, barrel / 2, wide)));
    // The piston goes along inside, from one end to the other.
    const piston = plus(a, along, Math.max(5, Math.min(barrel - 5, far - least * 0.86 + 5)));
    draw("moving", joint.body, line(plus(piston, across, -wide + 2), plus(piston, across, wide - 2)));
    draw("moving", joint.body, line(piston, b));
    // One that swings stands on a pin at each end.
    const axis = unitOf(frame.way(joint.axis));
    if (joint.kind === "turn" || Math.abs(axis[0] * along[1] - axis[1] * along[0]) > 0.05) {
      pivot(a, !joint.on, joint.body);
      pivot(b, false, joint.body);
    }
  }
  function lengthNow(joint: Mover) {
    const base = poseOn(joint);
    const from = base ? point(base, joint.drive!.from!) : joint.drive!.from!;
    return Math.hypot(...add(point(poses.get(joint.body)!, joint.drive!.to!), from, -1));
  }
  function grip(body: Body, pose: Matrix) {
    const at = on(pose, body.grip!.at);
    const middle = endsOf(body).map((spot) => on(pose, spot));
    // It opens away from the body that carries it.
    const from: Flat = [middle.reduce((sum, [x]) => sum + x, 0) / middle.length, middle.reduce((sum, [, y]) => sum + y, 0) / middle.length];
    const flat = frame.view === "top";
    const down: Flat = flat ? [0, 1] : Math.abs(at[1] - from[1]) < 1 ? [0, 1] : [0, Math.sign(at[1] - from[1])];
    const up = plus([0, 0], down, -1);
    if (flat) return draw("moving", body.id, circle(at, 5));
    if (body.grip!.by === "suction") draw("filled", body.id, closed(plus(at, [-9, 0]), plus(at, [9, 0]), plus(plus(at, [4, 0]), up, 8), plus(plus(at, [-4, 0]), up, 8)));
    else if (body.grip!.by === "jaws") for (const side of [-10, 10]) draw("moving", body.id, line(plus(plus(at, [side, 0]), down, 8), plus(plus(at, [side, 0]), up, 6), plus(plus(at, [0, 0]), up, 6)));
    else if (body.grip!.by === "magnet") draw("filled", body.id, closed(...corners(plus(at, up, 4), [1, 0], 9, 4)));
    else draw("moving", body.id, line(plus(at, [-14, 0]), plus(at, [14, 0])));
  }
  /** How far a drive goes: a dashed way beside it with its number. */
  function travel(joint: Mover) {
    const base = poseOn(joint);
    const far = Math.abs(joint.to) >= Math.abs(joint.from) ? joint.to : joint.from;
    const axis = base ? direction(base, joint.axis) : joint.axis;
    if (joint.kind === "slide") {
      const way = frame.way(axis);
      if (long(way) / frame.scale < 0.2) return;
      const along = unitOf(way);
      const ends = endsOf(mechanism.bodies.find(({ id }) => id === joint.body)!).map((spot) => on(base, spot));
      const across: Flat = Math.abs(along[1]) > 0.7 ? [1, 0] : [0, -1];
      const reach = Math.max(...ends.map(([x, y]) => x * across[0] + y * across[1]));
      const at = on(base, joint.at);
      const a = plus(at, across, reach - (at[0] * across[0] + at[1] * across[1]) + 20);
      const b = plus(a, way, far);
      arrow(a, b);
      const middle = plus(a, [b[0] - a[0], b[1] - a[1]], 0.5);
      say({ at: across[0] ? plus(middle, [8, 4]) : plus(middle, [0, -7]), text: words!.mm(Math.abs(far)), kind: "size", side: across[0] ? "start" : "middle", joint: joint.id });
      return;
    }
    if (Math.abs(dot(axis, EYES[frame.view].eye)) < 0.99 || Math.abs(far) >= 360) return;
    const at = on(base, joint.at);
    const ends = endsOf(mechanism.bodies.find(({ id }) => id === joint.body)!).map((spot) => on(base, spot));
    const tip = ends.reduce((best, one) => (long([one[0] - at[0], one[1] - at[1]]) > long([best[0] - at[0], best[1] - at[1]]) ? one : best), at);
    const r = long([tip[0] - at[0], tip[1] - at[1]]) * 0.55;
    if (r < 14) return;
    const start = Math.atan2(tip[1] - at[1], tip[0] - at[0]);
    // Seen from the eye, and down is more on a screen.
    const turn = (-far * Math.PI * dot(axis, EYES[frame.view].eye)) / 180;
    const spot = (u: number): Flat => [at[0] + r * Math.cos(start + turn * u), at[1] + r * Math.sin(start + turn * u)];
    const arc = Array.from({ length: 25 }, (_, k) => spot(k / 24));
    draw("way", joint.body, line(...arc));
    head(arc.at(-1)!, unitOf([arc.at(-1)![0] - arc.at(-2)![0], arc.at(-1)![1] - arc.at(-2)![1]]));
    const label = spot(0.5);
    const out = unitOf([label[0] - at[0], label[1] - at[1]]);
    say({ at: plus(plus(label, out, 12), [0, 4]), text: words!.degrees(Math.abs(far)), kind: "size", side: "middle", joint: joint.id });
  }
  function arrow(a: Flat, b: Flat) {
    draw("way", null, line(a, b));
    head(b, unitOf([b[0] - a[0], b[1] - a[1]]));
  }
  function head(tip: Flat, way: Flat) {
    const across = square(way);
    draw("filled", null, closed(tip, plus(plus(tip, way, -8), across, 2.5), plus(plus(tip, way, -8), across, -2.5)));
  }
}

const corners = (at: Flat, along: Flat, half: number, wide: number): Flat[] => {
  const across = square(along);
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => plus(plus(at, along, u! * half), across, v! * wide));
};

/** The shortest a cylinder gets between the ends of its joint. */
function shortest(mechanism: Mechanism, joint: Mover): number {
  return Math.min(
    ...[joint.from, joint.to].map((value) => {
      const poses = posesOf(mechanism, { values: { [joint.id]: value }, held: {} });
      const base = joint.on ? poses.get(mechanism.joints.find(({ id }) => id === joint.on)!.body)! : undefined;
      return Math.hypot(...add(point(poses.get(joint.body)!, joint.drive!.to!), base ? point(base, joint.drive!.from!) : joint.drive!.from!, -1));
    }),
  );
}

/** How far a joint goes: between its limits, or as far as the pin takes it. */
function rangeOfJoint(mechanism: Mechanism, joint: Mover): [number, number] {
  for (const { loop, linkage } of loopsOf(mechanism.joints).loops) {
    const k = loop.followers.indexOf(joint.id);
    if (k < 0) continue;
    const places = linkage.table.map(({ follow }) => follow[k]! + joint.from);
    return [Math.min(...places), Math.max(...places)];
  }
  return [joint.from, joint.to];
}

/** A handle on the sketch: a spot that goes along with a size, so that pulling it changes the size. */
export type Handle = { size: string; view: ConceptView; at: Flat; /** Pixels it goes for one more of the size. */ way: Flat };
/** The least a handle must go for one mm or degree, in mm, to be one you can pull. */
const PULLS = 0.15;

/**
 * For each size the spot of the sketch that follows it the most: the end of an arm, the place of a table, or, for the limit of a joint,
 * where what it moves ends. `handles` finds them by making each size a little bigger and looking what goes along.
 */
export function handlesOf(idea: ConceptIdea, mechanism: Mechanism, frames: readonly Frame[], stand: Stand): Handle[] {
  const spots = (one: Mechanism) => {
    const poses = posesOf(one, stand);
    const here = one.bodies.flatMap((body) => (body.kind === "product" ? [] : endsHeld(body).map((spot) => point(poses.get(body.id)!, spot))));
    const ends = one.joints.flatMap((joint) => {
      const far = posesOf(one, { values: { ...stand.values, [joint.id]: Math.abs(joint.to) >= Math.abs(joint.from) ? joint.to : joint.from }, held: {} });
      return joint.drive ? endsHeld(one.bodies.find(({ id }) => id === joint.body)!).map((spot) => point(far.get(joint.body)!, spot)) : [];
    });
    return [...here, ...ends];
  };
  const was = spots(mechanism);
  const taken: Flat[] = [];
  return idea.sizes.flatMap((size): Handle[] => {
    if (!/^(mm|deg|°)$/.test(size.unit)) return [];
    const now = mechanism.sizes[size.name]!;
    const by = Math.max((size.max - size.min) / 200, 0.01) * (now + Math.max((size.max - size.min) / 200, 0.01) > size.max ? -1 : 1);
    const { mechanism: next } = mechanismOf(idea, { ...mechanism.sizes, [size.name]: now + by });
    if (!next) return [];
    const then = spots(next);
    if (then.length !== was.length) return [];
    let best: (Handle & { pulls: number }) | null = null;
    for (const frame of frames)
      for (const [k, spot] of was.entries()) {
        const way = frame.way(add(then[k]!, spot, -1)).map((one) => one / by) as unknown as Flat;
        const at = frame.at(spot);
        const pulls = long(way) / frame.scale;
        if (pulls < PULLS || (best && pulls <= best.pulls * 1.02) || taken.some((other) => long([other[0] - at[0], other[1] - at[1]]) < 16)) continue;
        best = { size: size.name, view: frame.view, at, way, pulls };
      }
    if (!best) return [];
    taken.push(best.at);
    return [{ size: best.size, view: best.view, at: best.at, way: best.way }];
  });
}
/** Where a body can be held: the ends of its lines, the middle of the top of its boxes, and the edge and the far end of its rounds. */
const endsHeld = (body: Body): Vec[] => [...body.lines.flatMap((points) => [points.at(-1)!, points[0]!]), ...body.boxes.map(({ from, to }): Vec => [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, to[2]]), ...body.rounds.flatMap((one) => [...ringOf(one.at, one.axis, one.r, 4), add(one.at, one.axis, one.long)])];

/** The size a pull of `by` pixels from `handle` gives, in its limits and in steps an engineer would write. */
export function pulled(handle: Handle, from: number, by: Flat, { min, max }: { min: number; max: number }): number {
  const [x, y] = handle.way;
  const value = from + (by[0] * x + by[1] * y) / (x * x + y * y);
  return Math.min(max, Math.max(min, value));
}
