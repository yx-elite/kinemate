import { EYES, type Flat, hullOf, ringOf } from "./flat.ts";
import { direction, dot, type Matrix, point, times, type Vec } from "./matrix.ts";
import { farEnds, posesAt } from "./pose.ts";
import type { Block, Part, Resolved } from "./resolve.ts";
import { type Bounds, fitIn, round, together, wordsIn } from "./room.ts";
import { SMALL } from "./small.ts";

// The plan as a drawing: front, side and top view in first-angle projection, from the plan alone. First in mm
// (`sheetOf`), then laid out on a screen (`layOut`), so its words keep their size whatever the machine's.

/** One outline of a part's copy in a view, or a hole or pocket on it. `far`: where it stands at the other end of its way. */
export type Drawn = { part: string; kind: "body" | "detail" | "product" | "far"; points: Flat[] };
export type SheetView = { id: "front" | "side" | "top"; drawn: Drawn[]; box: { from: Flat; to: Flat }; /** Where each part shows the most, and how much of it. */ seen: Map<string, { at: Flat; area: number }> };
export type Sheet = { views: Record<SheetView["id"], SheetView>; /** Sizes of the whole, in mm. */ rest: { from: Vec; to: Vec }; far: { from: Vec; to: Vec }; ways: { joint: string; name: string; from: Vec; to: Vec }[]; turns: Turn[]; numbers: Map<string, number> };
/** What turns, in the view that looks along its axis: its middle and how far it reaches in mm, and the degrees it goes, against the clock. */
type Turn = { view: SheetView["id"]; at: Flat; reach: number; from: number; to: number };

/** The corners of a block, a round one as many: its outline in any view is the hull of them. */
function cornersOf(block: Block): Vec[] {
  if (block.shape === "box") return [0, 1, 2, 3, 4, 5, 6, 7].map((k) => [k & 1 ? block.to[0] : block.from[0], k & 2 ? block.to[1] : block.from[1], k & 4 ? block.to[2] : block.from[2]]);
  return [0, block.length].flatMap((far) => ringOf(block.at.map((x, i) => x + block.axis[i]! * far) as Vec, block.axis, block.d / 2));
}

/** In a loop: a big machine has more corners than a call takes as its arguments, and a worker takes few. */
const lowest = (list: readonly number[]) => list.reduce((a, b) => Math.min(a, b), Infinity);
const highest = (list: readonly number[], from = -Infinity) => list.reduce((a, b) => Math.max(a, b), from);
const both = (of: (i: 0 | 1) => number): Flat => [of(0), of(1)];
const inside = ([x, y]: Flat, points: readonly Flat[]) => {
  let is = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [a, b] = [points[i]!, points[j]!];
    if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) is = !is;
  }
  return is;
};

/** How finely a view is looked over for what shows where. */
const CELLS = 90;

function viewOf(id: SheetView["id"], machine: Resolved, far: Record<string, Matrix>): SheetView {
  const { right, up, eye } = EYES[id];
  const flat = (v: Vec): Flat => [dot(v, right), dot(v, up)];
  const bodies: { deep: number; near: number; drawn: Drawn[] }[] = [];
  const ghosts: Drawn[] = [];
  for (const part of machine.parts) {
    const product = part.kind === "product";
    if (SMALL.has(part.stock?.item ?? "")) continue;
    for (const copy of part.copies) {
      for (const block of part.blocks) {
        const corners = cornersOf(block).map((corner) => point(copy.place, corner));
        const depths = corners.map((corner) => dot(corner, eye));
        bodies.push({ near: product ? Infinity : Math.max(...depths), deep: Math.min(...depths), drawn: [{ part: part.id, kind: product ? "product" : "body", points: hullOf(corners.map(flat)) }] });
      }
      const details = detailsOf(part).filter(({ out }) => dot(direction(copy.place, out), eye) > 0.99);
      for (const { ring } of details) {
        const points = ring.map((corner) => point(copy.place, corner));
        // Just over the face it is on.
        const near = Math.max(...points.map((corner) => dot(corner, eye))) + 0.01;
        bodies.push({ near, deep: near, drawn: [{ part: part.id, kind: "detail", points: points.map(flat) }] });
      }
      const move = far[copy.id];
      if (move && part.kind !== "bought") for (const block of part.blocks) ghosts.push({ part: part.id, kind: "far", points: hullOf(cornersOf(block).map((corner) => flat(point(times(move, copy.place), corner)))) });
    }
  }
  bodies.sort((a, b) => a.near - b.near || a.deep - b.deep);
  const drawn = [...ghosts, ...bodies.flatMap((body) => body.drawn)];
  const every = drawn.flatMap(({ points }) => points);
  const box = { from: both((i) => lowest(every.map((p) => p[i]))), to: both((i) => highest(every.map((p) => p[i]))) };
  return { id, drawn, box, seen: seenIn(drawn, box) };
}

/** The mouths of a part's holes and pockets, in its own frame. */
function detailsOf(part: Part): { out: Vec; ring: Vec[] }[] {
  const holes = part.ports.flatMap(({ hole, spots, out }) => (hole ? spots.flatMap((spot) => [hole.outer, hole.head?.d ?? 0].filter((d) => d > 0).map((d) => ({ out, ring: ringOf(spot, out, d / 2) }))) : []));
  const through = part.ports.flatMap(({ hole, spots, out }) => {
    if (!hole || hole.depth !== null || part.kind !== "made") return [];
    const deep = part.box.from.reduce((sum, from, i) => sum + Math.abs(out[i]!) * (part.box.to[i]! - from), 0);
    const back = out.map((x) => -x || 0) as Vec;
    return spots.map((spot) => ({ out: back, ring: ringOf(spot.map((x, i) => x + back[i]! * deep) as Vec, back, hole.outer / 2) }));
  });
  const pockets = part.features.flatMap((feature) => {
    if (feature.kind !== "pocket") return [];
    const axis = feature.opens.findIndex((x) => Math.abs(x) > 0.5);
    const mouth = feature.opens[axis]! > 0 ? feature.to[axis]! : feature.from[axis]!;
    const [a, b] = [0, 1, 2].filter((i) => i !== axis) as [number, number];
    const corner = (p: number, q: number) => {
      const v: Vec = [0, 0, 0];
      v[axis] = mouth;
      v[a] = p;
      v[b] = q;
      return v;
    };
    return [{ out: feature.opens, ring: [corner(feature.from[a]!, feature.from[b]!), corner(feature.to[a]!, feature.from[b]!), corner(feature.to[a]!, feature.to[b]!), corner(feature.from[a]!, feature.to[b]!)] }];
  });
  return [...holes, ...through, ...pockets];
}

/** Which part shows at each cell of the view, and from that the best place to point at each. */
function seenIn(drawn: readonly Drawn[], { from, to }: SheetView["box"]): SheetView["seen"] {
  const step = Math.max(to[0] - from[0], to[1] - from[1]) / CELLS;
  const [wide, high] = [Math.ceil((to[0] - from[0]) / step), Math.ceil((to[1] - from[1]) / step)];
  const shows: (string | null)[] = Array(wide * high).fill(null);
  const middle = (k: number): Flat => [from[0] + ((k % wide) + 0.5) * step, from[1] + (Math.floor(k / wide) + 0.5) * step];
  for (const { part, kind, points } of drawn) {
    if (kind === "detail" || kind === "far") continue;
    const xs = points.map((p) => Math.floor((p[0] - from[0]) / step));
    const ys = points.map((p) => Math.floor((p[1] - from[1]) / step));
    for (let y = Math.max(0, Math.min(...ys)); y <= Math.min(high - 1, Math.max(...ys)); y++)
      for (let x = Math.max(0, Math.min(...xs)); x <= Math.min(wide - 1, Math.max(...xs)); x++) {
        const k = y * wide + x;
        // The product is see-through: it is pointed at only where nothing else is.
        if (kind === "product" ? shows[k] === null && inside(middle(k), points) : inside(middle(k), points)) shows[k] = part;
      }
  }
  const cells = new Map<string, number[]>();
  shows.forEach((part, k) => part && cells.set(part, [...(cells.get(part) ?? []), k]));
  return new Map(
    [...cells].map(([part, ks]) => {
      const points = ks.map(middle);
      const centre = both((i) => points.reduce((sum, p) => sum + p[i], 0) / points.length);
      // A cell of the part itself: the middle of a frame may be a hole.
      const at = points.reduce((best, p) => (Math.hypot(p[0] - centre[0], p[1] - centre[1]) < Math.hypot(best[0] - centre[0], best[1] - centre[1]) ? p : best));
      return [part, { at, area: ks.length * step * step }];
    }),
  );
}

/** The three views of a plan, in mm. */
export function sheetOf(machine: Resolved): Sheet {
  const far = posesAt(machine, farEnds(machine));
  const views = { front: viewOf("front", machine, far), side: viewOf("side", machine, far), top: viewOf("top", machine, far) };
  const made = machine.parts.filter((part) => part.kind !== "product");
  // The first step of a plan may hold only the product.
  const solid = made.length > 0 ? made : machine.parts;
  const boxOf = (moved: boolean) => {
    const corners = solid.flatMap((part) => part.copies.flatMap((copy) => part.blocks.flatMap(cornersOf).map((corner) => point(moved && far[copy.id] ? times(far[copy.id]!, copy.place) : copy.place, corner))));
    return { from: [0, 1, 2].map((i) => lowest(corners.map((c) => c[i]!))) as Vec, to: [0, 1, 2].map((i) => highest(corners.map((c) => c[i]!))) as Vec };
  };
  const ways = machine.joints.flatMap((joint) => {
    // The biggest thing it moves shows its way.
    const moved = solid.flatMap((part) => part.copies.filter((copy) => joint.moves.includes(copy.id)).map((copy) => ({ part, copy, size: part.box.to.reduce((sum, to, i) => sum * (to - part.box.from[i]!), 1) })));
    const biggest = moved.sort((a, b) => b.size - a.size)[0];
    if (!biggest || joint.kind !== "slide") return [];
    const at = [0, 1, 2].map((i) => (biggest.part.box.from[i]! + biggest.part.box.to[i]!) / 2) as Vec;
    return [{ joint: joint.id, name: joint.name, from: point(biggest.copy.place, at), to: point(times(far[biggest.copy.id]!, biggest.copy.place), at) }];
  });
  const turns = machine.joints.flatMap((joint): Turn[] => {
    const view = (["front", "side", "top"] as const).find((id) => Math.abs(dot(joint.axis, EYES[id].eye)) > 0.99);
    if (joint.kind !== "turn" || !view) return [];
    const { right, up, eye } = EYES[view];
    const at: Flat = [dot(joint.origin, right), dot(joint.origin, up)];
    const reach = highest(solid.flatMap((part) => part.copies.filter((copy) => joint.moves.includes(copy.id)).flatMap((copy) => part.blocks.flatMap(cornersOf).map((corner) => point(copy.place, corner)).map((v) => Math.hypot(dot(v, right) - at[0], dot(v, up) - at[1])))), 1);
    const way = Math.sign(dot(joint.axis, eye));
    return [{ view, at, reach, from: joint.from * way, to: joint.to * way }];
  });
  return { views, turns, rest: boxOf(false), far: boxOf(true), ways, numbers: new Map(machine.parts.map((part, k) => [part.id, k + 1])) };
}

/** A number in a ring, `at`, with a line to the part it names. */
export type Balloon = { part: string; n: number; at: Flat; to: Flat };
/** A size: its line from `a` to `b`, and where its two thin lines start. */
export type Dim = { a: Flat; b: Flat; from: [Flat, Flat]; text: string };
/** The way something turns: an arc that ends in an arrowhead along `way`, where its words stand, and how far it goes. */
export type Arc = { points: Flat[]; way: Flat; degrees: number; at: Flat };
/** The sheet on a screen of `width` x `height`, in pixels. */
export type Laid = { scale: number; views: { id: SheetView["id"]; drawn: Drawn[]; title: Flat; /** Where the 0 of the machine stands in it. */ zero: Flat }[]; balloons: Balloon[]; dims: Dim[]; arcs: Arc[]; width: number; height: number };

/** Room for the numbers at a side, between two sizes, and round them, and how big a number is, in pixels. */
const [NUMBERS, LEVEL, GAP, RING] = [46, 24, 42, 20];
/** How far outside what turns its arc stands, in pixels, and the most degrees it shows. */
const [ARC, MOST] = [9, 300];
const short = (value: number) => String(Number(value.toFixed(1)));

/** Lays the views out as large as they fit with air round all of it: front, the side at its right, the top under it. */
export function layOut(sheet: Sheet, size: { width: number; height: number }): Laid {
  const { scale, by } = fitIn(size, (scale) => takenBy(laidAt(sheet, scale, [0, 0])), 1);
  const { place, ...laid } = laidAt(sheet, scale, by);
  return { ...laid, scale, views: laid.views.map(({ box: _, ...view }) => ({ ...view, drawn: sheet.views[view.id].drawn.map((one) => ({ ...one, points: one.points.map(place[view.id]) })) })), ...size };
}

/** The room of what an arc says, about: its words come from the page. */
const turnWords = (at: Flat) => wordsIn(at, "36 turns");
/** The room that all of it takes: the views with their names, the sizes, the arcs and the numbers. */
const takenBy = ({ views, dims, arcs, balloons }: ReturnType<typeof laidAt>): Bounds =>
  [
    ...views.flatMap(({ box, title }) => [round(box), wordsIn(title, "Left side")]),
    ...dims.map(({ a, b, from }) => round([a, b, ...from], 4)),
    ...arcs.flatMap(({ points, at }) => [round(points, 2), turnWords(at)]),
    ...balloons.map(({ at }) => round([at], RING / 2)),
  ].reduce(together);

/** Where everything stands at a scale, with the corner of the front view's lines at `x0`, `y0`. The lines of the views themselves are left out: only their corners are there. */
function laidAt(sheet: Sheet, scale: number, [x0, y0]: Flat) {
  const { front, side, top } = sheet.views;
  const size = ({ box }: SheetView): Flat => [box.to[0] - box.from[0], box.to[1] - box.from[1]];
  const [f, s] = [size(front), size(side)];
  const near = (a: Vec, b: Vec) => a.every((x, i) => Math.abs(x - b[i]!) < 0.5);
  const upright = [
    { from: sheet.rest.from[2], to: sheet.rest.to[2] },
    ...sheet.ways.filter(({ from, to }) => Math.abs(to[2] - from[2]) > 0.5).map(({ from, to }) => ({ from: from[2], to: to[2] })),
    ...(Math.abs(sheet.far.to[2] - sheet.rest.to[2]) > 0.5 ? [{ from: sheet.rest.from[2], to: sheet.far.to[2] }] : []),
  ];
  const flatWays = (i: 0 | 1) => sheet.ways.filter(({ from, to }) => !near(from, to) && Math.abs(to[i] - from[i]) > 0.5).map(({ from, to }) => ({ from: from[i], to: to[i] }));
  const wide = [...flatWays(0), { from: sheet.rest.from[0], to: sheet.rest.to[0] }];
  const deep = [...flatWays(1).map(({ from, to }) => ({ from: -from, to: -to })), { from: -sheet.rest.to[1], to: -sheet.rest.from[1] }];
  const sizes = Math.max(upright.length, 1) * LEVEL + GAP;
  const under = Math.max(wide.length, deep.length) * LEVEL + GAP;
  const at = (view: SheetView, left: number, above: number) => (p: readonly [number, number]): Flat => [left + (p[0] - view.box.from[0]) * scale, above + (view.box.to[1] - p[1]) * scale];
  const place = {
    front: at(front, x0, y0),
    side: at(side, x0 + f[0] * scale + sizes, y0),
    top: at(top, x0, y0 + f[1] * scale + under),
  };
  const dims: Dim[] = [];
  const level = (bottom: number, k: number) => bottom + 14 + (k + 0.5) * LEVEL;
  const right = x0 + f[0] * scale;
  upright.forEach(({ from, to }, k) => {
    const [a, b] = [place.front([0, from])[1], place.front([0, to])[1]];
    dims.push({ a: [level(right, k), a], b: [level(right, k), b], from: [[right + 3, a], [right + 3, b]], text: short(Math.abs(to - from)) });
  });
  const across = (list: readonly { from: number; to: number }[], view: "front" | "side") => {
    const bottom = y0 + f[1] * scale;
    list.forEach(({ from, to }, k) => {
      const [a, b] = [place[view]([from, 0])[0], place[view]([to, 0])[0]];
      dims.push({ a: [a, level(bottom, k)], b: [b, level(bottom, k)], from: [[a, bottom + 3], [b, bottom + 3]], text: short(Math.abs(to - from)) });
    });
  };
  across(wide, "front");
  across(deep, "side");
  const views = ([front, side, top] as const).map((view) => ({
    id: view.id,
    box: [place[view.id](view.box.from), place[view.id](view.box.to)],
    title: [place[view.id](view.box.from)[0], place[view.id](view.box.to)[1] - 10] as Flat,
    zero: place[view.id]([0, 0]),
  }));
  const arcs = sheet.turns.map(({ view, at: middle, reach, from, to }): Arc => {
    const [x, y] = place[view](middle);
    const r = reach * scale + ARC;
    const sweep = Math.max(-MOST, Math.min(MOST, to - from));
    const on = (angle: number, out = 0): Flat => [x + Math.cos((angle * Math.PI) / 180) * (r + out), y - Math.sin((angle * Math.PI) / 180) * (r + out)];
    // It stands round the upper right, where the view has no numbers.
    const start = 45 - sweep / 2;
    const end = ((start + sweep) * Math.PI) / 180;
    const sign = Math.sign(sweep);
    return { points: Array.from({ length: 49 }, (_, k) => on(start + (sweep * k) / 48)), way: [-Math.sin(end) * sign, -Math.cos(end) * sign], degrees: Math.abs(to - from), at: on(45, 14) };
  });
  // The numbers at the right keep clear of how far something turns there.
  const numbersAt = Math.max(x0 + (f[0] + s[0]) * scale + sizes + NUMBERS - 12, ...arcs.flatMap(({ at }, k) => (sheet.turns[k]!.view === "side" ? [turnWords(at).to[0] + RING / 2 + 6] : [])));
  return { arcs, views, place, balloons: balloonsOf(sheet, place, { left: x0 - NUMBERS + 12, right: numbersAt }), dims };
}

/** Each number beside the view that shows its part best, in a column, in the order of what it points at, so no two lines cross. */
function balloonsOf(sheet: Sheet, place: Record<SheetView["id"], (p: readonly [number, number]) => Flat>, { left, right }: { left: number; right: number }): Balloon[] {
  const columns: Record<SheetView["id"], Balloon[]> = { front: [], side: [], top: [] };
  const most = (id: SheetView["id"]) => Math.max(3, Math.floor((((sheet.views[id].box.to[1] - sheet.views[id].box.from[1]) * Math.abs(place[id]([0, 1])[1] - place[id]([0, 0])[1])) / (RING + 6)) + 1));
  for (const [part, n] of sheet.numbers) {
    const ways = (["front", "side", "top"] as const)
      .flatMap((id) => {
        const seen = sheet.views[id].seen.get(part);
        return seen ? [{ id, at: seen.at, score: seen.area * (id === "front" ? 2 : 1) }] : [];
      })
      .sort((a, b) => b.score - a.score);
    const best = ways.find(({ id }) => columns[id].length < most(id)) ?? ways[0];
    if (best) columns[best.id].push({ part, n, at: [best.id === "side" ? right : left, 0], to: place[best.id](best.at) });
  }
  const spread = (list: Balloon[], from: number, to: number) => {
    list.sort((a, b) => a.to[1] - b.to[1]);
    const gap = RING + 6;
    const ys = list.map(({ to: [, y] }) => Math.min(Math.max(y, from), to));
    for (let k = 1; k < ys.length; k++) ys[k] = Math.max(ys[k]!, ys[k - 1]! + gap);
    const over = Math.max(0, (ys.at(-1) ?? 0) - to);
    for (let k = ys.length - 1, limit = to; k >= 0; k--, limit -= gap) ys[k] = over ? Math.min(ys[k]!, limit) : ys[k]!;
    return list.map((one, k): Balloon => ({ ...one, at: [one.at[0], Math.round(ys[k]!)] }));
  };
  const edges = (id: SheetView["id"]) => [place[id](sheet.views[id].box.to)[1], place[id](sheet.views[id].box.from)[1]] as const;
  // The front's and the top's numbers share one column, so they keep clear of each other.
  const under = edges("front")[1] + RING;
  return [...spread(columns.front, edges("front")[0], under), ...spread(columns.top, under + RING + 6, edges("top")[1]), ...spread(columns.side, ...edges("side"))];
}
