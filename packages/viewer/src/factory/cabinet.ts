import { stageFactory } from "@kinemate/design/tokens";
import type { FactorySide } from "@kinemate/schema";
import { type BufferGeometry, CylinderGeometry, ExtrudeGeometry, Float32BufferAttribute, LatheGeometry, type Matrix4, MeshStandardMaterial, Path, PlaneGeometry, Shape, Vector2 } from "three";
import { boxAt, type Drawings, merge, metric, placed } from "./shapes.ts";
import { type Patterns, TILE } from "./textures.ts";

// A mobile drawer cabinet of red powder-coated steel: a body with a bevelled lid, a folded frame
// around its front, three drawers with dark bar handles, a back panel held by rivets, and four
// swivel castors with rubber wheels in zinc forks. It is four drawings, whatever the number of
// cabinets: the red steel, the handles, the zinc and the rubber. The powder coat's fine peel is a
// picture. In its own frame X runs across its front, -Y faces the machine, and Z is up from the
// floor.

/** The cabinet, in metres: its width, depth and height over all, the height of its castors, and its lid's. */
export const CABINET = { width: 0.58, depth: 0.46, height: 0.75, castors: 0.12, lid: 0.035 };
/** The frame around the front opening: its width at the sides, top and bottom, and how deep it stands. */
const FRAME = { side: 0.035, top: 0.03, bottom: 0.04, deep: 0.022 };
/** How round the steel's folded edges are, and the gap around each drawer. */
const EDGE = 0.005;
const GAP = 0.004;
/** The drawers' heights, as shares: the bottom one is the deepest. */
const DRAWERS = [1, 1, 1.4];
/** A castor's wheel radius and width, and how far its axle trails behind the swivel. */
const WHEEL = { radius: 0.05, width: 0.03, trail: 0.012 };

const { width, depth, height, castors, lid } = CABINET;
/** The front of the frame, and the top of the body under the lid. */
const FRONT = -depth / 2;
const BODY = height - lid;

/** Paints a whole shape one grey, which the material's colour is multiplied by: 1 leaves it as it is. */
function shade(shape: BufferGeometry, grey: number) {
  shape.setAttribute("color", new Float32BufferAttribute(new Array(shape.getAttribute("position").count * 3).fill(grey), 3));
  return shape;
}

/**
 * Sheet steel cut to `outline` and `thick` thick along Z from 0, with its edges folded round by
 * EDGE. Its picture is in metres, scaled to the powder coat's.
 */
function sheet(outline: Shape, thick: number) {
  const shape = new ExtrudeGeometry(outline, { depth: thick - 2 * EDGE, bevelThickness: EDGE, bevelSize: EDGE, bevelSegments: 1, curveSegments: 1 }).translate(0, 0, EDGE);
  const uv = shape.getAttribute("uv");
  for (let at = 0; at < uv.count; at++) uv.setXY(at, uv.getX(at) / TILE.powder, uv.getY(at) / TILE.powder);
  return shape;
}

/** A rectangle from `left` to `right` and `low` to `high`, as an outline or a hole. */
function rectangle<T extends Path>(into: T, left: number, low: number, right: number, high: number): T {
  into.moveTo(left, low);
  into.lineTo(right, low);
  into.lineTo(right, high);
  into.lineTo(left, high);
  into.closePath();
  return into;
}

/** A sheet standing in the front: its outline across X and up Z, `thick` deep, its face `face` back from the front. */
const upright = (outline: Shape, thick: number, face: number) => sheet(outline, thick).rotateX(Math.PI / 2).translate(0, FRONT + face + thick, 0);

/** Where each drawer's front runs, from the bottom of the opening up. */
function drawerSpans() {
  const low = castors + FRAME.bottom + EDGE + GAP;
  const room = BODY - FRAME.top - EDGE - GAP - low;
  const share = (room - GAP * (DRAWERS.length - 1)) / DRAWERS.reduce((sum, part) => sum + part, 0);
  let top = BODY - FRAME.top - EDGE - GAP;
  return DRAWERS.map((part) => {
    const span = { low: top - part * share, high: top };
    top = span.low - GAP;
    return span;
  });
}

/** The red steel: body, lid, front frame, drawer fronts, the dark opening behind them, and the back panel with its rivets. */
function bodyShape() {
  const half = width / 2;
  const frame = rectangle(new Shape(), -half + EDGE, castors + EDGE, half - EDGE, BODY - EDGE);
  frame.holes.push(rectangle(new Path(), -half + FRAME.side, castors + FRAME.bottom, half - FRAME.side, BODY - FRAME.top));
  const inner = half - FRAME.side - EDGE - GAP;
  const fronts = drawerSpans().map(({ low, high }) => upright(rectangle(new Shape(), -inner + EDGE, low + EDGE, inner - EDGE, high - EDGE), 0.014, 0.006));
  const opening = new PlaneGeometry(2 * inner + 2 * GAP, BODY - castors - FRAME.top - FRAME.bottom).rotateX(Math.PI / 2);
  const outer = 0.002;
  const top = sheet(rectangle(new Shape(), -half - outer + EDGE, -depth / 2 - outer + EDGE, half + outer - EDGE, depth / 2 + outer - EDGE), lid).translate(0, 0, BODY);
  const box = placed(metric(width, depth - FRAME.deep + 0.002, BODY - castors, TILE.powder), 0, (FRONT + FRAME.deep + depth / 2) / 2 - 0.001, (castors + BODY) / 2);
  const back = placed(metric(width - 0.07, 0.004, BODY - castors - 0.07, TILE.powder), 0, depth / 2 + 0.002, (castors + BODY) / 2);
  const rivets = [castors + 0.03, (castors + BODY) / 2, BODY - 0.025].flatMap((z) => [-1, 1].map((x) => placed(new CylinderGeometry(0.006, 0.006, 0.006, 8), x * (half - 0.017), depth / 2, z)));
  return merge([
    ...[box, back, top, upright(frame, FRAME.deep, 0), ...fronts].map((piece) => shade(piece, 1)),
    shade(placed(opening, 0, FRONT + FRAME.deep - 0.0025, (castors + FRAME.bottom + BODY - FRAME.top) / 2), 0.12),
    ...rivets.map((rivet) => shade(rivet, 0.55)),
  ]);
}

/** The bar handles, one on each drawer: a square bar on two short stand-offs, at the same height under each drawer's top. */
function handleShape() {
  const length = 0.3;
  const face = FRONT + 0.006;
  const spans = drawerSpans();
  const below = (spans[0].high - spans[0].low) / 2;
  return merge(
    spans.flatMap(({ high }) => {
      const z = high - below;
      return [
        placed(metric(length, 0.015, 0.02, 1), 0, face - 0.031, z),
        ...[-1, 1].map((end) => placed(metric(0.016, 0.026, 0.015, 1), end * (length / 2 - 0.016), face - 0.012, z)),
      ];
    }),
  );
}

/** Where the castors stand under the body's corners, and how far each has swivelled. */
const CORNERS = [
  [-1, -1, 0],
  [1, -1, 0.15],
  [-1, 1, Math.PI / 2 - 0.3],
  [1, 1, Math.PI / 2 + 0.2],
].map(([x, y, turn]) => boxAt(x * (width / 2 - 0.055), y * (depth / 2 - 0.055), 0, 1, 1, 1, turn));

/** Four castors from `pieces`, the shapes of one castor at its swivel's foot, its axle along Y. */
const fourCastors = (pieces: () => BufferGeometry[]) => merge(CORNERS.flatMap((corner: Matrix4) => pieces().map((piece) => piece.applyMatrix4(corner))));

/** An axle-long cylinder along Y, `radius` round and `long` long, on the wheel's axle. */
const onAxle = (radius: number, long: number, sides: number) => new CylinderGeometry(radius, radius, long, sides).translate(WHEEL.trail, 0, WHEEL.radius);

/** A castor's zinc: its top plate, the swivel's race, the fork's crown and legs, the axle and the wheel's hub. */
function zincShape() {
  const crown = castors - 0.016;
  return fourCastors(() => [
    metric(0.075, 0.062, 0.004, 1).translate(0, 0, castors - 0.002),
    new CylinderGeometry(0.026, 0.028, 0.01, 16).rotateX(Math.PI / 2).translate(0, 0, castors - 0.009),
    metric(0.05, 0.044, 0.004, 1).translate(0, 0, crown),
    ...[-1, 1].map((y) => metric(0.03, 0.003, crown - WHEEL.radius + 0.004, 1).translate(WHEEL.trail / 2, y * (WHEEL.width / 2 + 0.004), (crown + WHEEL.radius - 0.004) / 2)),
    onAxle(0.006, WHEEL.width + 0.016, 8),
    onAxle(0.02, WHEEL.width + 0.002, 16),
  ]);
}

/** A castor's rubber wheel: a tyre turned round its axle, its tread a little rounded at the shoulders. */
function rubberShape() {
  const [r, w] = [WHEEL.radius, WHEEL.width / 2];
  const profile = [
    [0.019, -w],
    [r - 0.004, -w],
    [r, -w + 0.005],
    [r, w - 0.005],
    [r - 0.004, w],
    [0.019, w],
  ].map(([x, y]) => new Vector2(x, y));
  return fourCastors(() => [new LatheGeometry(profile, 20).translate(WHEEL.trail, 0, r)]);
}

/** The materials and shapes of the cabinet, made once a hall: each pair is one drawing. */
export function cabinetKit(patterns: Patterns) {
  const material = (color: string, roughness: number, metalness: number, more = {}) => new MeshStandardMaterial({ color, roughness, metalness, ...more });
  return [
    { material: material(stageFactory.cabinet, 0.72, 0.05, { vertexColors: true, bumpMap: patterns.powder, bumpScale: 0.08, roughnessMap: patterns.powder }), shape: bodyShape() },
    { material: material(stageFactory.cabinetHandle, 0.7, 0.2), shape: handleShape() },
    { material: material(stageFactory.zinc, 0.3, 0.85), shape: zincShape() },
    { material: material(stageFactory.castor, 0.85, 0), shape: rubberShape() },
  ];
}
export type CabinetKit = ReturnType<typeof cabinetKit>;

/** Puts a cabinet at `place`, on `side` when given: its foot's middle at the place's origin, its drawers to its -Y. */
export function cabinet(drawings: Drawings, kit: CabinetKit, place: Matrix4, side?: FactorySide) {
  for (const { material, shape } of kit) drawings.put(material, shape, place, side);
}
