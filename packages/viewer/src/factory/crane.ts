import { stageFactory } from "@kinemate/design/tokens";
import { BoxGeometry, BufferGeometry, CatmullRomCurve3, Color, CylinderGeometry, ExtrudeGeometry, Float32BufferAttribute, LatheGeometry, Matrix4, MeshStandardMaterial, PlaneGeometry, Quaternion, Shape, TubeGeometry, Vector2, Vector3 } from "three";
import type { Column, Reach } from "./hall.ts";
import { RACK } from "./racks.ts";
import { bar, type Drawings, merge, metric, placed, unit } from "./shapes.ts";
import { PENDANT_FACES, type Patterns, SIGNS, TILE } from "./textures.ts";

// An overhead crane, as in a maker's catalogue: one yellow box girder on two end trucks, whose
// wheels run on rails on dark steel runway beams, held by brackets on the hall's columns. A geared
// motor drives each truck. An electric wire rope hoist hangs on a trolley under the girder, its
// rope wound on a drum, and two falls of rope carry a striped hook block with a forged hook and its
// safety latch. Flat cables hang in loops from a festoon rail beside the girder, a grey control box
// sits on its back, and a yellow pendant control hangs on its own cable.
//
// It is ten drawings, one shape for each material: the yellow steel is two, the girder and the end
// truck, drawn twice. The small print, the buttons and the rope's strands are pictures. In the hall's frame: X across the
// hall, the runway along Y, Z up, in metres.

/** The girder: its box's depth and width, the bottom flange the hoist runs on, its plates' thickness, how far it clears the racks, and how low it is at least. */
const GIRDER = { deep: 0.7, wide: 0.36, flange: 0.52, plate: 0.022, clear: 0.15, lowest: 7.6 };
/** An end truck: its box's length, width and depth, how far apart its wheels are, and their radius and height under its top. */
const TRUCK = { long: 2.6, wide: 0.3, deep: 0.28, base: 2.1, wheel: 0.15, axle: 0.2 };
/** The runway: how far in from the wall it runs, its I-beam's depth, flange and plates, and the rail on it. */
const RUNWAY = { inset: 0.45, deep: 0.5, flange: 0.3, plate: 0.02, rail: 0.05 };
/** The hoist: how far its middle is in from the front of the racks on the right, its drum's radius with the rope on it and its length, and how far behind and below the girder the drum is. */
const HOIST = { inset: 1.2, drum: 0.17, long: 0.6, behind: 0.1, below: 0.42 };
/** The hook block's sheave: the radius the rope runs round. */
const SHEAVE = 0.108;
/** How high the bottom of the hook and of the pendant hang over the floor. */
const HANG = { hook: 3.8, pendant: 1.3 };
/** How far the hook is turned on its swivel, so its curve shows from the front. */
const HOOK_TURN = -0.5;
/** The festoon: how far its rail is in front of the girder's face, how far apart its cable trolleys are, and how deep the cables hang. */
const FESTOON = { out: 0.25, pitch: 0.32, sag: 0.5 };

const ALONG_Y = new Vector3(0, 1, 0);
const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
const colour = (hex: string, shade = 1) => new Color(hex).multiplyScalar(shade);
const MOTOR = colour(stageFactory.craneMotor);
const BOX = colour(stageFactory.craneBox);
const DARK = colour(stageFactory.craneMotor, 0.55);
const MACHINED = colour(stageFactory.machined);
const FORGED = colour(stageFactory.forged);

/** A box `sx` by `sy` by `sz` with its middle at x, y, z, its picture `tile` metres a repeat. */
const block = (x: number, y: number, z: number, sx: number, sy: number, sz: number, tile = TILE.wear) => placed(metric(sx, sy, sz, tile), x, y, z);

/** A round rod `radius` thick from `from` to `to`, with `sides` sides, its picture's length in rope strands. */
function rod(radius: number, from: Vector3, to: Vector3, sides = 12) {
  const length = from.distanceTo(to);
  const shape = new CylinderGeometry(radius, radius, length, sides, 1, sides < 8);
  const uv = shape.getAttribute("uv");
  for (let at = 0; at < uv.count; at++) uv.setXY(at, uv.getX(at) * 6, (uv.getY(at) * length) / TILE.rope);
  return shape.applyMatrix4(new Matrix4().compose(from.clone().lerp(to, 0.5), new Quaternion().setFromUnitVectors(ALONG_Y, to.clone().sub(from).normalize()), new Vector3(1, 1, 1)));
}

/** A disc or short drum `radius` round and `long` long, its axis along X, with its middle at x, y, z. */
const acrossX = (radius: number, long: number, x: number, y: number, z: number, sides = 16) => placed(new CylinderGeometry(radius, radius, long, sides).rotateZ(Math.PI / 2), x, y, z);
/** The same, its axis along Y. */
const acrossY = (radius: number, long: number, x: number, y: number, z: number, sides = 16) => placed(new CylinderGeometry(radius, radius, long, sides), x, y, z);

/** Paints a whole shape in `paint`, which the material's colour is multiplied by. */
function tint(shape: BufferGeometry, paint: Color) {
  const count = shape.getAttribute("position").count;
  const values = new Float32Array(count * 3);
  for (let at = 0; at < count; at++) paint.toArray(values, at * 3);
  shape.setAttribute("color", new Float32BufferAttribute(values, 3));
  return shape;
}

/** Scales a shape's picture, whose coordinates are in metres, to `tile` metres a repeat. */
function tiled(shape: BufferGeometry, tile: number) {
  const uv = shape.getAttribute("uv");
  for (let at = 0; at < uv.count; at++) uv.setXY(at, uv.getX(at) / tile, uv.getY(at) / tile);
  return shape;
}

/** Fits each face's picture of a box, or a flat square's, into its part of a sheet: `faces[n]` is [left, bottom, right, top] for face n, or `rest` for the others. */
function onSheet(shape: BufferGeometry, rest: readonly number[], faces: Record<number, readonly number[]> = {}) {
  const uv = shape.getAttribute("uv");
  for (let at = 0; at < uv.count; at++) {
    const [left, bottom, right, top] = faces[Math.floor(at / 4)] ?? rest;
    uv.setXY(at, left + uv.getX(at) * (right - left), bottom + uv.getY(at) * (top - bottom));
  }
  return shape;
}

/**
 * A flat plate cut to `outline`, drawn in X and Y, `thick` thick, stood with the outline's X along
 * `across` and its Y up, centred on its thickness, its edges rounded by `bevel`. Its picture is in
 * metres, `tile` a repeat.
 */
function plate(outline: Shape, thick: number, across: Vector3, tile: number, bevel = 0) {
  const shape = new ExtrudeGeometry(outline, { depth: thick - 2 * bevel, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 10 }).translate(0, 0, -thick / 2 + bevel);
  const out = across.clone().cross(new Vector3(0, 0, 1));
  return tiled(shape, tile).applyMatrix4(new Matrix4().makeBasis(across, new Vector3(0, 0, 1), out));
}

/** The hook's middle line in its own plane, X across and Z up from the top of its shank: down the shank, round the bowl, up to its tip. */
const HOOK_LINE = [
  [0, 0],
  [0, -0.06],
  [0, -0.1],
  [0.012, -0.14],
  [0.05, -0.18],
  [0.068, -0.225],
  [0.055, -0.27],
  [0.02, -0.297],
  [-0.02, -0.3],
  [-0.055, -0.28],
  [-0.072, -0.245],
  [-0.074, -0.205],
  [-0.064, -0.175],
  [-0.05, -0.16],
];
/**
 * How thick the hook is along its line: [share of the line, depth in its plane, width across it].
 * Round at the shank, deepest at the bottom of the bowl where the load sits, thin at the tip.
 */
const HOOK_THICK = [
  [0, 0.044, 0.044],
  [0.22, 0.044, 0.044],
  [0.4, 0.056, 0.04],
  [0.62, 0.062, 0.04],
  [0.8, 0.04, 0.03],
  [0.97, 0.018, 0.016],
  [1, 0.003, 0.003],
];

/** The hook's depth and width at `share` of its line. */
function hookThickAt(share: number) {
  const after = HOOK_THICK.findIndex(([at]) => at >= share);
  const [from, to] = [HOOK_THICK[Math.max(0, after - 1)], HOOK_THICK[after]];
  const t = to[0] === from[0] ? 0 : (share - from[0]) / (to[0] - from[0]);
  return [from[1] + (to[1] - from[1]) * t, from[2] + (to[2] - from[2]) * t];
}

/**
 * A forged hook, its shank's top at the origin, in the XZ plane: a section swept along its line,
 * egg-shaped, wider on the inside of the bowl as a forged hook is.
 */
function hookShape() {
  const line = new CatmullRomCurve3(HOOK_LINE.map(([x, z]) => v(x, 0, z)));
  const [steps, around] = [36, 12];
  const positions: number[] = [];
  const uvs: number[] = [];
  const index: number[] = [];
  for (let step = 0; step <= steps; step++) {
    const share = step / steps;
    const point = line.getPointAt(share);
    const tangent = line.getTangentAt(share);
    // Toward the inside of the bowl, in the hook's plane.
    const inner = v(tangent.z, 0, -tangent.x);
    const [deep, wide] = hookThickAt(share);
    for (let corner = 0; corner < around; corner++) {
      const angle = (corner / around) * Math.PI * 2;
      const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
      const at = point.clone().addScaledVector(inner, (cos * deep) / 2);
      at.y += (sin * wide * (1 + 0.18 * cos)) / 2;
      positions.push(at.x, at.y, at.z);
      uvs.push(corner / around, share);
    }
  }
  for (let step = 0; step < steps; step++) {
    for (let corner = 0; corner < around; corner++) {
      const [a, b] = [step * around + corner, step * around + ((corner + 1) % around)];
      index.push(a, b, a + around, a + around, b, b + around);
    }
  }
  const shape = new BufferGeometry().setIndex(index);
  shape.setAttribute("position", new Float32BufferAttribute(positions, 3));
  shape.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
  shape.computeVertexNormals();
  return shape;
}

/** A wheel with a flange on each side, turned round Y: `radius` at its tread, `wide` across. */
function wheelShape(radius: number, wide: number) {
  const [half, lip] = [wide / 2, radius * 0.1];
  const profile = [
    [radius * 0.3, -half],
    [radius + lip, -half],
    [radius + lip, -half + 0.008],
    [radius, -half + 0.016],
    [radius, half - 0.016],
    [radius + lip, half - 0.008],
    [radius + lip, half],
    [radius * 0.3, half],
  ].map(([r, y]) => new Vector2(r, y));
  return new LatheGeometry(profile, 20);
}

/** An electric motor `radius` round and `long` long, its axis along Y from its foot: a body with cooling fins along it. */
function motorShape(radius: number, long: number) {
  const fins = 18;
  const outline = new Shape();
  for (let fin = 0; fin < fins; fin++) {
    const angle = (fin / fins) * Math.PI * 2;
    const step = (Math.PI * 2) / fins;
    for (const [share, reach] of [
      [0, radius * 0.86],
      [0.3, radius],
      [0.5, radius],
      [0.8, radius * 0.86],
    ]) {
      const at = angle + share * step;
      if (fin === 0 && share === 0) outline.moveTo(Math.cos(at) * reach, Math.sin(at) * reach);
      else outline.lineTo(Math.cos(at) * reach, Math.sin(at) * reach);
    }
  }
  return new ExtrudeGeometry(outline, { depth: long, bevelEnabled: false }).rotateX(-Math.PI / 2);
}

/** The crane's materials: each is one drawing. */
function craneLooks(patterns: Patterns) {
  const standard = (color: string, roughness: number, metalness: number, more = {}) => new MeshStandardMaterial({ color, roughness, metalness, ...more });
  return {
    yellow: standard(stageFactory.crane, 0.5, 0.15, { map: patterns.wear }),
    paint: standard(stageFactory.white, 0.5, 0.35, { vertexColors: true }),
    steel: standard(stageFactory.white, 0.32, 0.85, { vertexColors: true }),
    runway: standard(stageFactory.runway, 0.62, 0.55, { map: patterns.mill }),
    rope: standard(stageFactory.rope, 0.38, 0.8, { map: patterns.rope }),
    cable: standard(stageFactory.bumper, 0.55, 0),
    block: standard(stageFactory.white, 0.45, 0.15, { map: patterns.stripes }),
    pendant: standard(stageFactory.white, 0.4, 0, { map: patterns.pendant }),
    signs: standard(stageFactory.white, 0.55, 0, { map: patterns.signs, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
  };
}

/** The pieces of the crane, by what they are made of, each merged into one shape once built. */
type Pieces = { paint: BufferGeometry[]; steel: BufferGeometry[]; rope: BufferGeometry[]; cable: BufferGeometry[]; block: BufferGeometry[]; pendant: BufferGeometry[]; signs: BufferGeometry[] };

/** The girder in yellow steel: its box, top plate, bottom flange, end plates, and the gussets that hold it on the trucks. */
function girderShape(length: number, y: number, low: number, trucks: number) {
  const { deep, wide, flange, plate: thick } = GIRDER;
  const gusset = new Shape([new Vector2(0, 0), new Vector2(0.3, 0), new Vector2(0, 0.42)]);
  const gussets = [-1, 1].flatMap((end) =>
    [trucks - 0.1, trucks + 0.1].flatMap((x) => [-1, 1].map((face) => plate(gusset, 0.016, v(0, face, 0), TILE.wear).translate(end * x, y + (face * wide) / 2, low))),
  );
  return merge([
    block(0, y, low + thick / 2, length, flange, thick),
    block(0, y, low + deep / 2, length, wide, deep - 2 * thick),
    block(0, y, low + deep - thick / 2, length, wide + 0.06, thick),
    ...[-1, 1].map((end) => block(end * (length / 2 - 0.01), y, low + deep / 2, 0.02, wide + 0.08, deep + 0.02)),
    ...gussets,
  ]);
}

/** An end truck in yellow steel, in its own frame: its top's middle at the origin, X out toward the wall. Its box, end plates, the seat under the girder, the bearing housings and their bolts. */
function truckShape() {
  const { long, wide, deep, base, axle } = TRUCK;
  return merge([
    block(0, 0, -deep / 2, wide, long, deep),
    ...[-1, 1].map((end) => block(0, end * (long / 2 + 0.0125), -deep / 2 - 0.01, wide + 0.04, 0.025, deep + 0.04)),
    block(0, 0, 0.01, wide + 0.04, 0.72, 0.02),
    ...[-1, 1].flatMap((end) => [
      acrossX(0.075, wide + 0.06, 0, (end * base) / 2, -axle),
      ...[0, 1, 2, 3].map((bolt) => acrossX(0.012, wide + 0.05, 0, (end * base) / 2 + 0.1 * Math.cos(Math.PI / 4 + (bolt * Math.PI) / 2), -axle + 0.1 * Math.sin(Math.PI / 4 + (bolt * Math.PI) / 2), 6)),
    ]),
  ]);
}

/** What else stands on an end truck, in its frame: its wheels, its geared motor, and its rubber buffers. */
function onTruck(pieces: Pieces, place: Matrix4) {
  const { long, wide, base, wheel, axle } = TRUCK;
  const at = (shape: BufferGeometry) => shape.applyMatrix4(place);
  for (const end of [-1, 1]) {
    pieces.steel.push(at(tint(wheelShape(wheel, 0.09).rotateZ(Math.PI / 2).translate(0, (end * base) / 2, -axle), MACHINED)));
    pieces.cable.push(at(acrossY(0.07, 0.12, 0, end * (long / 2 + 0.085), -0.14)));
    pieces.steel.push(at(tint(acrossY(0.09, 0.02, 0, end * (long / 2 + 0.03), -0.14), MACHINED)));
  }
  const side = -(wide / 2 + 0.07);
  pieces.paint.push(
    ...[
      block(side, base / 2, 0, 0.14, 0.24, 0.28),
      motorShape(0.085, 0.36).translate(side - 0.01, 0.55, 0.075),
      acrossY(0.1, 0.03, side - 0.01, 0.92, 0.075),
      block(side - 0.01, 0.72, 0.17, 0.1, 0.12, 0.05),
    ].map((shape) => at(tint(shape, MOTOR))),
    at(tint(acrossY(0.078, 0.05, side - 0.01, 0.53, 0.075), DARK)),
  );
}

/** The runway beams along the walls, each an I-beam with its rail on top, on brackets with knee braces on the columns, and a stop at each end. */
function runwayShape(wall: Reach, columns: Column[], x: number, top: number) {
  const { deep, flange, plate: thick, rail } = RUNWAY;
  const length = 2 * wall.y - 0.2;
  const low = top - deep;
  const parts: BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const at = side * x;
    parts.push(
      block(at, 0, low + thick / 2, flange, length, thick, TILE.mill),
      block(at, 0, low + deep / 2, 0.014, length, deep - 2 * thick, TILE.mill),
      block(at, 0, top - thick / 2, flange, length, thick, TILE.mill),
      block(at, 0, top + rail / 2, rail, length, rail, TILE.mill),
      ...[-1, 1].map((end) => block(at, end * (length / 2 - 0.1), top + 0.12, 0.2, 0.12, 0.24, TILE.mill)),
    );
  }
  const braces: Matrix4[] = [];
  for (const column of columns) {
    const side = Math.sign(column.x);
    if (column.side !== "left" && column.side !== "right") continue;
    const [face, far] = [wall.x - 0.18, x - flange / 2 - 0.03];
    parts.push(block((side * (face + far)) / 2, column.y, low - 0.11, face - far, 0.3, 0.22, TILE.mill));
    bar(braces, v(side * face, column.y, low - 0.9), v(side * (far + 0.12), column.y, low - 0.2), 0.08);
  }
  return merge([...parts, ...braces.map((brace) => unit.clone().applyMatrix4(brace))]);
}

/** A hanging loop of flat cable from `from` to `to`, `sag` deep. */
const loop = (from: Vector3, to: Vector3, sag: number) =>
  new TubeGeometry(new CatmullRomCurve3([from, from.clone().add(v(0.01, 0, -0.12)), from.clone().lerp(to, 0.5).add(v(0, 0, -sag)), to.clone().add(v(-0.01, 0, -0.12)), to]), 18, 0.011, 5);

/**
 * Builds the crane in `drawings`, its girder over racks `racks` metres tall, in a hall whose walls
 * stand `wall` from the middle, its runway held by `columns`. It stands over the aisle line in
 * front of the back racks, and steps aside with the back. Its hoist is parked toward the right
 * wall, still in front of the racks there, and its hook hangs above head height.
 */
export function crane(drawings: Drawings, patterns: Patterns, wall: Reach, racks: number, columns: Column[]) {
  const looks = craneLooks(patterns);
  const { deep, wide } = GIRDER;
  const low = Math.max(GIRDER.lowest, racks + GIRDER.clear);
  const y = wall.y - RACK.wall - RACK.depth - 0.6;
  const trucks = wall.x - RUNWAY.inset;
  const length = 2 * (trucks + TRUCK.wide / 2);
  const pieces: Pieces = { paint: [], steel: [], rope: [], cable: [], block: [], pendant: [], signs: [] };
  const paint = (shape: BufferGeometry, tone = MOTOR) => pieces.paint.push(tint(shape, tone));
  const steel = (shape: BufferGeometry, tone = MACHINED) => pieces.steel.push(tint(shape, tone));

  drawings.put(looks.runway, runwayShape(wall, columns, trucks, low - TRUCK.axle - TRUCK.wheel - RUNWAY.rail), new Matrix4());
  drawings.put(looks.yellow, girderShape(length, y, low, trucks), new Matrix4(), "back");
  const truck = truckShape();
  for (const turn of [0, Math.PI]) {
    const place = new Matrix4().makeTranslation(0, y, low).multiply(new Matrix4().makeRotationZ(turn)).multiply(new Matrix4().makeTranslation(trucks, 0, 0));
    drawings.put(looks.yellow, truck, place, "back");
    onTruck(pieces, place);
  }

  // The hoist: a trolley on the bottom flange, a frame under it with the drum between its end
  // plates, the motor at one end and the gearbox at the other, and its contactor panel behind.
  const hoist = wall.x - RACK.wall - RACK.depth - HOIST.inset;
  const drum = v(hoist, y + HOIST.behind, low - HOIST.below);
  const ends = HOIST.long / 2 + 0.03;
  for (const face of [-1, 1]) {
    paint(block(hoist, y + face * 0.31, low - 0.05, 0.9, 0.025, 0.4));
    for (const x of [-1, 1]) {
      paint(acrossY(0.09, 0.04, hoist + x * 0.3, y + face * 0.335, low + 0.08));
      steel(wheelShape(0.06, 0.05).translate(hoist + x * 0.3, y + face * 0.22, low + GIRDER.plate + 0.06));
      paint(block(hoist + x * ends, y, low - 0.2, 0.1, 0.64, 0.1));
    }
    paint(block(hoist + face * ends, drum.y, drum.z, 0.05, 0.46, 0.5));
    steel(acrossX(0.19, 0.02, hoist + face * (HOIST.long / 2 + 0.005), drum.y, drum.z, 24));
  }
  paint(motorShape(0.14, 0.5).rotateZ(Math.PI / 2).translate(hoist - ends - 0.02, drum.y, drum.z));
  paint(acrossX(0.16, 0.03, hoist - ends - 0.04, drum.y, drum.z, 24));
  paint(acrossX(0.13, 0.08, hoist - ends - 0.56, drum.y, drum.z, 24), DARK);
  paint(block(hoist - ends - 0.26, drum.y, drum.z + 0.17, 0.16, 0.14, 0.08));
  paint(block(hoist + ends + 0.15, drum.y, drum.z, 0.25, 0.4, 0.46));
  paint(acrossX(0.15, 0.04, hoist + ends + 0.29, drum.y, drum.z, 24));
  paint(acrossX(0.09, 0.14, hoist + ends + 0.38, drum.y, drum.z + 0.08), DARK);
  paint(block(hoist, drum.y + 0.29, drum.z - 0.02, 0.5, 0.1, 0.36), BOX);
  const drumShape = new CylinderGeometry(HOIST.drum - 0.005, HOIST.drum - 0.005, HOIST.long, 28, 1, true).rotateZ(Math.PI / 2);
  const drumUv = drumShape.getAttribute("uv");
  for (let at = 0; at < drumUv.count; at++) drumUv.setXY(at, drumUv.getX(at) * 3, (drumUv.getY(at) * HOIST.long) / TILE.rope);
  pieces.rope.push(drumShape.translate(drum.x, drum.y, drum.z));

  // The hook block, under the drum's front: two falls of rope round its sheave, between striped
  // cheek plates, and the hook on its swivel under the crosshead, turned so its curve shows.
  const hook = hookShape();
  hook.computeBoundingBox();
  const fall = drum.y - HOIST.drum;
  const sheave = v(hoist + 0.05, fall, HANG.hook - hook.boundingBox!.min.z + 0.3);
  const cheek = new Shape();
  cheek.moveTo(-0.135, -0.17);
  cheek.lineTo(-0.135, 0);
  cheek.absarc(0, 0, 0.135, Math.PI, 0, true);
  cheek.lineTo(0.135, -0.17);
  cheek.lineTo(0.095, -0.26);
  cheek.lineTo(-0.095, -0.26);
  for (const face of [-1, 1]) pieces.block.push(plate(cheek, 0.032, v(face, 0, 0), TILE.block, 0.007).translate(sheave.x, sheave.y + face * 0.044, sheave.z));
  // Below the sheave the block is closed between its cheeks.
  const body = new Shape([new Vector2(-0.125, -0.06), new Vector2(0.125, -0.06), new Vector2(0.125, -0.17), new Vector2(0.09, -0.25), new Vector2(-0.09, -0.25), new Vector2(-0.125, -0.17)]);
  pieces.block.push(plate(body, 0.06, v(1, 0, 0), TILE.block).translate(sheave.x, sheave.y, sheave.z));
  steel(new LatheGeometry([0.03, 0.118, 0.104, 0.1, 0.104, 0.118, 0.03].map((r, at) => new Vector2(r, -0.022 + (at * 0.044) / 6)), 24).translate(sheave.x, sheave.y, sheave.z));
  // The axle's nuts and the tie bolts, through both cheeks.
  for (const [x, z, radius] of [
    [0, 0, 0.03],
    [-0.085, -0.19, 0.018],
    [0.085, -0.19, 0.018],
  ]) {
    steel(acrossY(radius * 1.4, 0.13, sheave.x + x, sheave.y, sheave.z + z, 20));
    steel(acrossY(radius, 0.15, sheave.x + x, sheave.y, sheave.z + z, 6));
  }
  // The swivel under the block: a collar, and the hook's nut on its shank.
  steel(acrossY(0.05, 0.03, 0, 0, 0, 20).rotateX(Math.PI / 2).translate(sheave.x, sheave.y, sheave.z - 0.275), FORGED);
  steel(acrossY(0.036, 0.03, 0, 0, 0, 6).rotateX(Math.PI / 2).translate(sheave.x, sheave.y, sheave.z - 0.305), FORGED);
  const swivel = new Matrix4().makeRotationZ(HOOK_TURN).setPosition(sheave.x, sheave.y, sheave.z - 0.3);
  steel(hook.applyMatrix4(swivel), FORGED);
  // The safety latch: a spring steel strip from the shank across the throat to the tip.
  const latch = new Vector3(-0.056, 0, -0.163).sub(v(-0.02, 0, -0.105));
  steel(new BoxGeometry(latch.length(), 0.022, 0.004).applyMatrix4(new Matrix4().makeRotationY(Math.atan2(-latch.z, latch.x))).translate(-0.038, 0, -0.134).applyMatrix4(swivel));
  for (const x of [-1, 1]) {
    const top = x < 0 ? drum.z : low - 0.41;
    pieces.rope.push(rod(0.008, v(sheave.x + x * SHEAVE, fall, sheave.z), v(sheave.x + x * SHEAVE, fall, top), 8));
  }
  paint(block(sheave.x + SHEAVE, fall, low - 0.33, 0.07, 0.07, 0.16));
  paint(block(hoist, fall, low - 0.22, 2 * ends, 0.06, 0.06));

  // The festoon: a rail on brackets in front of the girder, and cable trolleys between the right
  // end and the hoist, flat cables hanging in loops between them.
  const rail = v(0, y - wide / 2 - FESTOON.out, low + deep - 0.06);
  steel(block(0, rail.y, rail.z, length - 0.6, 0.04, 0.04));
  for (let x = -length / 2 + 0.4; x < length / 2 - 0.3; x += 1.5) {
    paint(block(x, (y - wide / 2 + rail.y) / 2 - 0.02, low + deep + 0.006, 0.05, FESTOON.out + 0.06, 0.012));
    paint(block(x, rail.y, rail.z + 0.04, 0.03, 0.03, 0.05));
  }
  const [first, last] = [hoist + 0.6, length / 2 - 0.45];
  const count = Math.max(2, Math.round((last - first) / FESTOON.pitch));
  const stops = Array.from({ length: count + 1 }, (_, at) => first + ((last - first) * at) / count);
  stops.forEach((x, at) => {
    paint(block(x, rail.y, rail.z - 0.045, 0.07, 0.06, 0.05));
    if (at === 0) return;
    for (const [offset, sag] of [
      [-0.013, FESTOON.sag],
      [0.013, FESTOON.sag - 0.05],
    ]) {
      pieces.cable.push(loop(v(stops[at - 1], rail.y + offset, rail.z - 0.07), v(x, rail.y + offset, rail.z - 0.07), sag));
    }
  });
  // The first trolley is towed by the hoist, and its cable runs down to the hoist's motor; the
  // last one is fixed, and its cable runs under the girder to the control box on its back.
  paint(block(first, rail.y, (rail.z + low) / 2, 0.03, 0.03, rail.z - low));
  paint(block((first + hoist + 0.45) / 2, (rail.y + y - 0.33) / 2, low + 0.1, first - hoist - 0.45, y - 0.33 - rail.y, 0.03));
  const box = v(length / 2 - 1.1, y + wide / 2 + 0.11, low + 0.38);
  paint(block(box.x, box.y, box.z, 0.6, 0.2, 0.55), BOX);
  for (const z of [-0.18, 0.18]) paint(block(box.x - 0.31, box.y + 0.06, box.z + z, 0.03, 0.04, 0.06), DARK);
  paint(block(box.x + 0.24, box.y + 0.105, box.z, 0.03, 0.02, 0.1), DARK);
  pieces.cable.push(
    new TubeGeometry(new CatmullRomCurve3([v(first, rail.y, rail.z - 0.07), v(first - 0.05, rail.y + 0.02, low - 0.05), v(hoist - 0.2, y - 0.15, low - 0.3), v(hoist - ends - 0.26, drum.y, drum.z + 0.21)]), 24, 0.011, 5),
    new TubeGeometry(new CatmullRomCurve3([v(last, rail.y, rail.z - 0.07), v(last + 0.1, y - 0.3, low - 0.12), v(last + 0.1, y + 0.3, low - 0.12), v(box.x + 0.2, box.y, box.z - 0.28)]), 24, 0.011, 5),
  );

  // The pendant control, on its own trolley beside the hoist, its cable straight down.
  const pendant = v(hoist - 0.55, rail.y, HANG.pendant);
  paint(block(pendant.x, rail.y, rail.z - 0.045, 0.07, 0.06, 0.05));
  pieces.cable.push(rod(0.007, v(pendant.x, rail.y, rail.z - 0.07), v(pendant.x, rail.y, pendant.z + 0.4), 6));
  paint(acrossY(0.02, 0.05, 0, 0, 0, 10).rotateX(Math.PI / 2).translate(pendant.x, pendant.y, pendant.z + 0.385), BOX);
  pieces.pendant.push(onSheet(placed(new BoxGeometry(0.09, 0.07, 0.36), pendant.x, pendant.y, pendant.z + 0.18), PENDANT_FACES.plain, { 3: PENDANT_FACES.front }));
  for (const z of [0, 0.36]) pieces.cable.push(block(pendant.x, pendant.y, pendant.z + z, 0.1, 0.08, 0.025));

  // Signs: the load on both faces of the girder, warning stickers near its ends and on the
  // control box, and the hoist's data plate.
  const sign = (rect: readonly number[], x: number, face: number, z: number, width: number, height: number, depth = wide / 2) =>
    pieces.signs.push(onSheet(new PlaneGeometry(width, height), rect).rotateX(Math.PI / 2).rotateZ(face > 0 ? Math.PI : 0).translate(x, y + face * (depth + 0.002), z));
  for (const face of [-1, 1]) sign(SIGNS.capacity, 0, face, low + deep / 2, 0.8, 0.4);
  for (const end of [-1, 1]) sign(SIGNS.warning, end * (length / 2 - 1.2), -1, low + deep / 2, 0.3, 0.3);
  sign(SIGNS.warning, box.x, 1, box.z + 0.08, 0.2, 0.2, wide / 2 + 0.21);
  sign(SIGNS.plate, hoist, 1, drum.z - 0.02, 0.24, 0.24, HOIST.behind + 0.34);

  const at = new Matrix4();
  for (const [look, list] of [
    [looks.paint, pieces.paint],
    [looks.steel, pieces.steel],
    [looks.rope, pieces.rope],
    [looks.cable, pieces.cable],
    [looks.block, pieces.block],
    [looks.pendant, pieces.pendant],
    [looks.signs, pieces.signs],
  ] as const) {
    drawings.put(look, merge(list), at, "back");
  }
}
