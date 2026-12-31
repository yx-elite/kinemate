import { stagePin } from "@kinemate/design/tokens";
import { type Box3, type Camera, Vector3 } from "three";
import type { ComparePlace } from "./compare-parts.ts";

/**
 * What a dimension on the machine says: how far something went (`went`), or how long it is now and how long it was (`size`).
 * `is` and `was` write a length in mm, which each line measures on the two models.
 */
export type CompareMeasure = ComparePlace & { is: (mm: number) => string } & ({ shows: "went" } | { shows: "size"; was: (mm: number) => string });

type Point = { x: number; y: number };
/** One dimension on the picture, in pixels: the two edges it measures between, the ends of its line, and its words. A `quiet` one says how it was. */
export type Dimension = { edges: [Point, Point]; line: [Point, Point]; text: string; quiet: boolean };

const AXES = ["x", "y", "z"] as const;
type Axis = (typeof AXES)[number];
/** Less than this, in metres, is no difference: a corner of one of the two models may be off by as much. */
const LEAST = 0.0005;
/** How far a line stands from what it measures, in pixels: how it was, how it is now, and how far it went. */
const AWAY = { was: 22, is: 48, went: 30 };

/** The axis along which `old` and `now` differ most, and by how much, or null when they don't. */
function differs({ shows }: CompareMeasure, old: Box3, now: Box3): { axis: Axis; by: number } | null {
  const of = (box: Box3) => (shows === "went" ? box.getCenter(new Vector3()) : box.getSize(new Vector3()));
  const change = of(now).sub(of(old));
  const axis = AXES.reduce((most, key) => (Math.abs(change[key]) > Math.abs(change[most]) ? key : most));
  return Math.abs(change[axis]) < LEAST ? null : { axis, by: change[axis] };
}

/** Whether there is a difference between the two boxes that a line can show. */
export const measurable = (what: CompareMeasure, old: Box3, now: Box3) => !old.isEmpty() && !now.isEmpty() && differs(what, old, now) !== null;

/**
 * The dimensions of `what`, from the box of its parts in each file, on a picture `width` by `height` that `camera` sees.
 * They stand off the edge nearest to the camera: over the top for something along the floor, and beside it for something
 * that goes up. None while an end is behind the camera.
 */
export function dimensionsOf(what: CompareMeasure, old: Box3, now: Box3, camera: Camera, width: number, height: number): Dimension[] {
  const found = differs(what, old, now);
  if (!found) return [];
  const { axis, by } = found;
  const both = old.clone().union(now);
  const eye = camera.position.clone().sub(both.getCenter(new Vector3()));
  const nearest = (key: Axis) => (eye[key] > 0 ? both.max[key] : both.min[key]);
  const corner = new Vector3(nearest("x"), nearest("y"), both.max.z);
  let behind = false;
  const seen = (point: Vector3): Point => {
    const { x, y, z } = point.clone().project(camera);
    behind ||= z > 1;
    return { x: ((x + 1) / 2) * width, y: ((1 - y) / 2) * height };
  };
  // A short step beside it, for the way there on the picture: a longer one could end behind a camera that is near to a small part.
  const step = camera.position.distanceTo(corner) / 100;
  const outward = axis === "z" ? besideOf(eye, corner, step, seen) : new Vector3(0, 0, 1);
  const dimension = (from: number, to: number, away: number, say: (mm: number) => string, quiet = false): Dimension => {
    const ends = [from, to].map((at) => corner.clone().setComponent(AXES.indexOf(axis), at)) as [Vector3, Vector3];
    const edges = ends.map(seen) as [Point, Point];
    const way = towards(edges[0], seen(ends[0].addScaledVector(outward, step)));
    return { edges, line: edges.map((edge) => along(edge, way, away)) as [Point, Point], text: say(Math.abs(to - from) * 1000), quiet };
  };
  // How far it went stands at the side it left, where its old place shows behind it. Up and down it stands at the top, which nothing hides.
  const side = by > 0 && axis !== "z" ? "min" : "max";
  const all = what.shows === "went" ? [dimension(old[side][axis], now[side][axis], AWAY.went, what.is)] : [dimension(now.min[axis], now.max[axis], AWAY.is, what.is), dimension(old.min[axis], old.max[axis], AWAY.was, what.was, true)];
  return behind ? [] : all;
}

/** The way to the right on the picture, along the floor: a line for something that goes up stands there. */
function besideOf(eye: Vector3, corner: Vector3, step: number, seen: (point: Vector3) => Point): Vector3 {
  const ways = (["x", "y"] as const).map((key) => new Vector3().setComponent(AXES.indexOf(key), Math.sign(eye[key]) || 1));
  const right = (way: Vector3) => seen(corner.clone().addScaledVector(way, step)).x;
  return right(ways[0]!) > right(ways[1]!) ? ways[0]! : ways[1]!;
}

const towards = (from: Point, to: Point): Point => {
  const long = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  return { x: (to.x - from.x) / long, y: (to.y - from.y) / long };
};
const along = (from: Point, way: Point, by: number): Point => ({ x: from.x + way.x * by, y: from.y + way.y * by });

// ---- Drawn ------------------------------------------------------------------------------------------

const SVG = "http://www.w3.org/2000/svg";
/** A thin line starts this far from the edge it comes from, and ends this far past the dimension's line. */
const [GAP, PAST] = [4, 5];
const ARROW = { long: 7, half: 2.6 };
/** In a shorter line than this the arrows point at each other from outside, on tails this long. */
const [SLIM, TAIL] = [26, 20];
/** About as wide as one letter of the words. */
const LETTER = 6.4;

/** The dimensions over the 3D picture, drawn as on a drawing: lines with arrows, and the words on them or beside a short one. */
export function createMeasures() {
  const layer = document.createElementNS(SVG, "svg");
  layer.setAttribute("aria-hidden", "true");
  Object.assign(layer.style, { position: "absolute", inset: "0", width: "100%", height: "100%", pointerEvents: "none" });
  let shown: { what: CompareMeasure; old: Box3; now: Box3 } | null = null;
  let colours: { disc: string; number: string } = stagePin.light;

  const put = (name: string, set: Record<string, string | number>, text = "") => {
    const made = document.createElementNS(SVG, name);
    for (const [key, value] of Object.entries(set)) made.setAttribute(key, String(typeof value === "number" ? Math.round(value * 10) / 10 : value));
    made.textContent = text;
    layer.append(made);
  };
  /** A line on a soft edge of the other colour, so it shows on any part. */
  const stroke = (from: Point, to: Point, opacity: number) => {
    const ends = { x1: from.x, y1: from.y, x2: to.x, y2: to.y, "stroke-linecap": "round" };
    put("line", { ...ends, stroke: colours.number, "stroke-width": 3.5, "stroke-opacity": 0.45 });
    put("line", { ...ends, stroke: colours.disc, "stroke-width": 1.3, "stroke-opacity": opacity });
  };
  const arrow = (tip: Point, way: Point, opacity: number) => {
    const back = along(tip, way, ARROW.long);
    const side = { x: -way.y, y: way.x };
    const corners = [tip, along(back, side, ARROW.half), along(back, side, -ARROW.half)];
    put("polygon", { points: corners.map(({ x, y }) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" "), fill: colours.disc, "fill-opacity": opacity });
  };
  const words = ({ line: [a, b], edges: [edge], text, quiet }: Dimension, opacity: number) => {
    const [from, to] = a.x <= b.x ? [a, b] : [b, a];
    const long = Math.hypot(to.x - from.x, to.y - from.y);
    const look = { fill: colours.disc, "fill-opacity": opacity, "font-size": quiet ? 12 : 13, "font-weight": quiet ? 500 : 600, stroke: colours.number, "stroke-width": 4, "stroke-opacity": 0.6, "stroke-linejoin": "round", "paint-order": "stroke", style: "font-variant-numeric: tabular-nums" };
    if (long <= text.length * LETTER) return put("text", { ...look, x: to.x + (long < SLIM ? TAIL + 6 : 9), y: (from.y + to.y) / 2 + 4 }, text);
    const [x, y] = [(from.x + to.x) / 2, (from.y + to.y) / 2].map((at) => Math.round(at * 10) / 10);
    const turn = (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI;
    // On the side of the line that is away from what it measures.
    put("text", { ...look, x: x!, y: y!, dy: a.y <= edge.y ? -6 : 16, "text-anchor": "middle", transform: `rotate(${turn.toFixed(1)} ${x} ${y})` }, text);
  };

  return {
    /** Lay this over the 3D picture, in the same box. */
    layer,
    /** Sets what to measure, with the box of its parts in each file. Says whether a line can show it. */
    show(what: CompareMeasure | null, old: Box3, now: Box3): boolean {
      shown = what && measurable(what, old, now) ? { what, old, now } : null;
      if (!shown) layer.replaceChildren();
      return shown !== null;
    },
    /** A light or a dark stage: the lines take the colour that shows on it. */
    setDark(dark: boolean) {
      colours = stagePin[dark ? "dark" : "light"];
    },
    /** Draws them where `camera` sees them now, on a picture `width` by `height`. */
    draw(camera: Camera, width: number, height: number) {
      if (!shown) return;
      layer.replaceChildren();
      for (const dimension of dimensionsOf(shown.what, shown.old, shown.now, camera, width, height)) {
        const { edges, line, quiet } = dimension;
        const opacity = quiet ? 0.7 : 1;
        const way = towards(line[0], line[1]);
        const back = { x: -way.x, y: -way.y };
        const slim = Math.hypot(line[1].x - line[0].x, line[1].y - line[0].y) < SLIM;
        edges.forEach((edge, at) => {
          const off = towards(edge, line[at]!);
          stroke(along(edge, off, GAP), along(line[at]!, off, PAST), 0.75);
        });
        stroke(slim ? along(line[0], back, TAIL) : line[0], slim ? along(line[1], way, TAIL) : line[1], opacity);
        arrow(line[0], slim ? back : way, opacity);
        arrow(line[1], slim ? way : back, opacity);
        words(dimension, opacity);
      }
    },
    dispose: () => layer.remove(),
  };
}
