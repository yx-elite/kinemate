import { stageFactory } from "@kinemate/design/tokens";
import { FACTORY_DEFAULTS, type FactoryFloor, type FactorySide } from "@kinemate/schema";
import { CircleGeometry, Color, CylinderGeometry, FrontSide, Material, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, Shape, ShapeGeometry, Vector2, Vector3 } from "three";
import { benchKit } from "./bench.ts";
import { cabinetKit } from "./cabinet.ts";
import { PALLET } from "./pallets.ts";
import { type RackKit, type Row, rowOn, SIDES, TOWARD } from "./racks.ts";
import { bar, boxAt, type Copies, type Drawings, facingDown, merge, metric, metricPlane, placed, Props, unit } from "./shapes.ts";
import { type Patterns, seeded, TILE } from "./textures.ts";

// The hall around the racks: its floor, walls, roof and steel, the lamps under the roof, the safety
// items on its columns, loading docks with roller doors and gates. All at real sizes, in metres. The
// workbenches are in bench.ts, the overhead crane in crane.ts.

/** How high over the floor a patch of shade lies: just over the floor's painted lines. */
const SHADE_HEIGHT = 0.007;

/**
 * A soft patch of shade on the floor under something that stands on `row`: centred `along` and
 * `across` it, `wide` along the row and `deep` across it. Real shadows would draw the whole hall
 * again for each picture; a patch is drawn once and still sets each piece on the floor.
 */
export function shadeOn(drawings: Drawings, kit: HallKit, row: Row, along: number, across: number, wide: number, deep: number) {
  drawings.put(kit.shade, kit.shapes.shade, row.place(along, across, SHADE_HEIGHT, wide, deep), row.side);
}

/** How high the roof is, in metres. */
const ROOF = 11;
/** How far apart the columns stand, at most, in metres. */
const BAY = 8;
/** The trusses that carry the roof: the heights of their lower and upper bars, and how far apart their uprights stand. */
const TRUSS = { low: 9.4, high: 10.6, every: 2 };
/** How high the lamps hang: nothing else that steps aside with the roof hangs lower. */
export const LAMPS = TRUSS.low - 1.2;
/** A roller door: how wide and how high its opening is. */
const DOOR = { width: 3, height: 3.5 };
/** A gate: how wide and how high its opening is at most, how wide its posts are, and how tall the bollards in front of them. */
const GATE = { width: 4.5, height: 4.5, post: 0.2, bollard: 1.1 };
/** How far the floor runs out beyond the walls, in metres. */
const RIM = 2;
/** The yard outside a gate: how wide and how long it is, long enough to fade into the haze, and how far the lane's lines run out onto it. */
const YARD = { width: 12, depth: 60, lines: 4 };

/** A size across X and along Y, from the hall's middle. */
export type Reach = { x: number; y: number };

/** How far each side's wall is turned around Z to face the middle of the hall, from the front wall's. */
const INWARD: Record<FactorySide, number> = { front: 0, back: Math.PI, left: -Math.PI / 2, right: Math.PI / 2 };

/** A flat shape `width` by `height` metres standing on its foot, facing +Y, as a wall or sign facing in from the front wall. */
const standing = (width: number, height: number, tile: number) => metricPlane(width, height, tile).rotateX(Math.PI / 2).rotateZ(Math.PI).translate(0, 0, height / 2);

/** An upright cylinder, standing on its foot. */
const post = (top: number, foot: number, height: number) => new CylinderGeometry(top, foot, height, 16).rotateX(Math.PI / 2).translate(0, 0, height / 2);

/** A round bollard, 168 mm across, standing on its foot, its picture at its true size. */
function bollard() {
  const shape = post(0.084, 0.084, GATE.bollard);
  const uv = shape.getAttribute("uv");
  for (let at = 0; at < uv.count; at++) uv.setXY(at, (uv.getX(at) * Math.PI * 0.168) / TILE.stripes, (uv.getY(at) * GATE.bollard) / TILE.stripes);
  return shape;
}

/** Each floor: its colour and how rough it is, and the colour of the lines painted on it. Epoxy takes the colour you choose (`paintFloor`). */
const FLOORS: Record<FactoryFloor, { colour: string; roughness: number; lines: string }> = {
  concrete: { colour: stageFactory.floor, roughness: 0.78, lines: stageFactory.lane },
  epoxy: { colour: FACTORY_DEFAULTS.epoxy, roughness: 0.38, lines: stageFactory.walkway },
};

/** The materials and shapes of a hall on `floor`, made once a factory for each floor. */
export function hallKit(patterns: Patterns, floor: FactoryFloor) {
  const standard = (color: string, roughness: number, metalness = 0, more = {}) => new MeshStandardMaterial({ color, roughness, metalness, ...more });
  const glowing = (color: string) => new MeshBasicMaterial({ color });
  const { colour, roughness, lines } = FLOORS[floor];
  const kit = {
    floor: standard(colour, roughness, 0, { map: patterns.concrete }),
    yard: standard(stageFactory.floor, FLOORS.concrete.roughness, 0, { map: patterns.concrete }),
    paint: standard(lines, 0.6, 0, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    hatch: standard(stageFactory.white, 0.6, 0, { map: patterns.stripes, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }),
    guard: standard(stageFactory.white, 0.5, 0.2, { map: patterns.stripes }),
    wall: standard(stageFactory.wall, 0.7, 0.15, { map: patterns.ribs, side: FrontSide }),
    wallFoot: standard(stageFactory.wallFoot, 0.85, 0, { side: FrontSide }),
    roof: standard(stageFactory.roof, 0.9),
    skylight: glowing(stageFactory.skylight),
    steel: standard(stageFactory.steel, 0.55, 0.6),
    dark: standard(stageFactory.darkSteel, 0.5, 0.3),
    lampHousing: standard(stageFactory.lampHousing, 0.45, 0.5),
    lampLight: glowing(stageFactory.lampLight),
    extinguisher: standard(stageFactory.extinguisher, 0.32, 0.1),
    sign: standard(stageFactory.white, 0.5, 0, { map: patterns.warning }),
    shutter: standard(stageFactory.shutter, 0.5, 0.5, { map: patterns.shutter }),
    rubber: standard(stageFactory.bumper, 0.9),
    signalRed: glowing(stageFactory.extinguisher),
    signalGreen: glowing(stageFactory.walkway),
    // Drawn over the floor and its lines, never hiding what stands on it.
    shade: new MeshBasicMaterial({ color: stageFactory.shade, map: patterns.shade, transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }),
    cabinet: cabinetKit(patterns),
    bench: benchKit(patterns),
    shapes: {
      shade: new PlaneGeometry(1, 1),
      column: hColumn(TRUSS.high),
      columnGuard: placed(metric(0.56, 0.56, 0.8, TILE.stripes), 0, 0, 0.4),
      lampHousing: post(0.2, 0.34, 0.32),
      lampLight: new CircleGeometry(0.3, 20).rotateX(Math.PI),
      extinguisher: post(0.085, 0.085, 0.52),
      sign: standing(0.4, 0.4, 0.4),
      shutter: standing(DOOR.width, DOOR.height, TILE.shutter),
      sill: metricPlane(DOOR.width, 0.5, TILE.stripes),
      gatePost: placed(metric(GATE.post + 0.04, 0.34, 1.6, TILE.stripes), 0, 0, 0.8),
      bollard: bollard(),
      yard: metricPlane(YARD.width, YARD.depth, TILE.floor),
    },
  };
  // The realistic style finds the floor, the walls and the lamps by these names.
  for (const [name, made] of Object.entries(kit)) if (made instanceof Material) made.name = name;
  return kit;
}
export type HallKit = ReturnType<typeof hallKit>;

/** The lines on an epoxy floor: green, or the first of these that stands out from the floor's own colour, on a screen's scale from 0 to 1. */
const LINES = [stageFactory.walkway, stageFactory.lane, stageFactory.white];
const STANDS_OUT = 0.5;

/** Paints the epoxy floor of `kit` in `colour`, and its lines in one that shows on it. */
export function paintFloor(kit: HallKit, colour: string) {
  const parts = (hex: string) => new Vector3(...new Color(hex).convertLinearToSRGB().toArray());
  const floor = parts(colour);
  kit.floor.color.set(colour);
  kit.paint.color.set(LINES.find((line) => parts(line).distanceTo(floor) > STANDS_OUT) ?? stageFactory.white);
}

/** An H-profile steel column `height` tall, standing on its foot: two flanges and the web between. */
function hColumn(height: number) {
  const flanges = [-0.17, 0.17].map((y) => placed(metric(0.36, 0.025, height, 1), 0, y, height / 2));
  return merge([...flanges, placed(metric(0.02, 0.32, height, 1), 0, 0, height / 2)]);
}

/** A column of the hall, where it stands and the wall it is in. */
export type Column = { x: number; y: number; side: FactorySide };

/** A gate's opening in its wall: its middle along the row, how wide and how high it is. */
export type Opening = { along: number; width: number; height: number };

/**
 * A wall `length` long and `height` high, standing on its foot and facing -Y, its picture covering
 * a metre. With `gap`, a hole `gap.width` wide whose middle is `gap.middle` along X runs up from
 * the floor to `gap.height`.
 */
function wallShape(length: number, height: number, gap?: Opening & { middle: number }) {
  const half = length / 2;
  const [from, to] = gap ? [gap.middle - gap.width / 2, gap.middle + gap.width / 2] : [half, half];
  /** Each piece: where it starts and ends along X, and its foot. The one over the hole stops nothing under it. */
  const pieces = [
    [-half, from, 0],
    [to, half, 0],
    [from, to, gap?.height ?? height],
  ].filter(([start, end, foot]) => end > start && foot < height);
  const outlines = pieces.map(([start, end, foot]) => new Shape([new Vector2(start, foot), new Vector2(end, foot), new Vector2(end, height), new Vector2(start, height)]));
  // Its picture's coordinates are where each corner is, in metres, so the ribs run on across the pieces.
  return new ShapeGeometry(outlines).rotateX(Math.PI / 2);
}

/**
 * The floor, walls and roof of a hall whose walls stand `wall` from the middle, drawn as a few
 * merged meshes. A side with an opening in `openings` leaves it in its wall.
 */
export function shell(kit: HallKit, wall: Reach, openings: Partial<Record<FactorySide, Opening>>): Mesh[] {
  const width = 2 * wall.x;
  const length = 2 * wall.y;
  const props = new Props();
  props.add(metricPlane(width + 2 * RIM, length + 2 * RIM, TILE.floor), kit.floor);
  for (const side of SIDES) {
    const { x, y } = TOWARD[side];
    const across = x === 0 ? width : length;
    // The wall's shape faces -Y, so it turns half a turn more than a shape facing +Y.
    const at = (inset: number) => new Matrix4().makeRotationZ(INWARD[side] + Math.PI).setPosition(x * (wall.x - inset), y * (wall.y - inset), 0);
    const opening = openings[side];
    // Where the opening's middle falls along the wall's own X, which runs either way along the row.
    const gap = opening && { ...opening, middle: rowOn(side).at(opening.along, 0, 0).applyMatrix4(at(0).invert()).x };
    props.add(wallShape(across, ROOF, gap), kit.wall, at(0));
    props.add(wallShape(across, 1.2, gap), kit.wallFoot, at(0.01));
  }
  props.add(facingDown.clone().scale(width, length, 1).translate(0, 0, ROOF), kit.roof);
  return props.meshes();
}

/** The hall's steel: columns along the walls, each on its wall's side, and under the roof a truss over each row of columns and the purlins between. Skylights in the roof. */
export function steelwork(drawings: Drawings, kit: HallKit, wall: Reach): Column[] {
  const columns: Column[] = [];
  const bars: Copies = [];
  const rows = Math.ceil((2 * wall.y) / BAY);
  for (let at = 0; at <= rows; at++) {
    const y = -wall.y + (at * 2 * wall.y) / rows;
    for (const side of ["left", "right"] as const) columns.push({ x: TOWARD[side].x * wall.x, y, side });
    for (let x = -wall.x; x < wall.x - 0.01; x += TRUSS.every) {
      const next = Math.min(x + TRUSS.every, wall.x);
      bar(bars, new Vector3(x, y, TRUSS.low), new Vector3(x, y, TRUSS.high), 0.08);
      bar(bars, new Vector3(x, y, TRUSS.low), new Vector3(next, y, TRUSS.high), 0.07);
    }
    for (const z of [TRUSS.low, TRUSS.high]) bar(bars, new Vector3(-wall.x, y, z), new Vector3(wall.x, y, z), 0.16);
  }
  // The gable walls' own columns, between the corner ones.
  const across = Math.ceil((2 * wall.x) / BAY);
  for (const side of ["front", "back"] as const) for (let at = 1; at < across; at++) columns.push({ x: -wall.x + (at * 2 * wall.x) / across, y: TOWARD[side].y * wall.y, side });
  for (let x = -wall.x; x <= wall.x + 0.01; x += 4) bar(bars, new Vector3(x, -wall.y, TRUSS.high + 0.12), new Vector3(x, wall.y, TRUSS.high + 0.12), 0.12);
  for (const place of bars) drawings.put(kit.steel, unit, place, "roof");
  for (const { x, y, side } of columns) {
    drawings.put(kit.steel, kit.shapes.column, boxAt(x, y, 0, 1, 1, 1, INWARD[side]), side);
    drawings.put(kit.guard, kit.shapes.columnGuard, boxAt(x, y, 0, 1, 1, 1), side);
    drawings.put(kit.shade, kit.shapes.shade, boxAt(x, y, SHADE_HEIGHT, 1, 1, 1), side);
  }
  for (const x of [-wall.x / 2, 0, wall.x / 2]) drawings.put(kit.skylight, facingDown, boxAt(x, 0, ROOF - 0.3, 1.4, 2 * wall.y - 4, 1));
  return columns;
}

/** High-bay lamps hanging under the trusses, between the rows of columns. */
export function lamps(drawings: Drawings, kit: HallKit, wall: Reach) {
  const rows = Math.ceil((2 * wall.y) / BAY);
  const across = Math.max(2, Math.round((2 * wall.x) / 7));
  for (let row = 0; row < rows; row++) {
    const y = -wall.y + ((row + 0.5) * 2 * wall.y) / rows;
    for (let at = 0; at < across; at++) {
      const x = -wall.x + ((at + 0.5) * 2 * wall.x) / across;
      drawings.put(kit.lampHousing, kit.shapes.lampHousing, boxAt(x, y, LAMPS, 1, 1, 1), "roof");
      drawings.put(kit.lampLight, kit.shapes.lampLight, boxAt(x, y, LAMPS - 0.002, 1, 1, 1), "roof");
      drawings.box(kit.dark, x, y, (LAMPS + TRUSS.low) / 2, 0.015, 0.015, TRUSS.low - LAMPS, "roof");
    }
  }
}

/** On each column, by turns: a fire extinguisher under its red sign, or a warning sign. Each steps aside with its wall. */
export function safety(drawings: Drawings, kit: HallKit, columns: Column[]) {
  columns.forEach(({ x, y, side }, at) => {
    const { x: outX, y: outY } = TOWARD[side];
    const inX = x - outX * 0.2;
    const inY = y - outY * 0.2;
    if (at % 2 === 0) {
      drawings.put(kit.extinguisher, kit.shapes.extinguisher, boxAt(inX, inY, 0.25, 1, 1, 1), side);
      drawings.put(kit.extinguisher, unit, boxAt(inX, inY, 1.95, 0.25, 0.02, 0.25, INWARD[side]), side);
    } else {
      drawings.put(kit.sign, kit.shapes.sign, boxAt(inX, inY, 2, 1, 1, 1, INWARD[side]), side);
    }
  });
}

/**
 * Places on the wall on `row`'s side, `wall` from the middle: `at` is the place `along` it and
 * `inset` in from it, at height z, its +Y facing the middle, and `box` puts a box there that steps
 * aside with its side.
 */
function onWall(drawings: Drawings, row: Row, wall: number) {
  const at = (along: number, inset: number, z: number, sAlong = 1, sInset = 1, sz = 1) => row.place(along, row.across(wall - inset), z, sAlong, sInset, sz, "wall");
  const box = (material: Material, along: number, inset: number, z: number, sAlong: number, sInset: number, sz: number) => drawings.put(material, unit, at(along, inset, z, sAlong, sInset, sz), row.side);
  return { at, box };
}

/**
 * A loading dock in the wall on `row`'s side, `wall` from the middle and `length` long: a roller
 * door in each bay between the wall's columns, each with its frame, rubber seals, a striped sill, a
 * dock lamp on a swinging arm and a red and green light, and pallets waiting in a marked place in
 * front of it.
 */
export function dockRow(drawings: Drawings, kit: HallKit, rack: RackKit, row: Row, wall: number, length: number) {
  const bays = Math.ceil(length / BAY);
  const pitch = length / bays;
  if (pitch < DOOR.width + 0.6) return;
  const { side } = row;
  const random = seeded(31 + SIDES.indexOf(side));
  const palette = stageFactory.boxes.map((hex) => new Color(hex));
  const woods = stageFactory.woods.map((hex) => new Color(hex));
  const { at, box } = onWall(drawings, row, wall);
  for (let bay = 0; bay < bays; bay++) {
    const along = -length / 2 + (bay + 0.5) * pitch;
    drawings.put(kit.shutter, kit.shapes.shutter, at(along, 0.03, 0), side);
    for (const edge of [-1, 1]) {
      box(kit.steel, along + edge * (DOOR.width / 2 + 0.08), 0.1, (DOOR.height + 0.2) / 2, 0.16, 0.2, DOOR.height + 0.2);
      box(kit.rubber, along + edge * (DOOR.width / 2 - 0.05), 0.06, DOOR.height / 2, 0.1, 0.06, DOOR.height);
    }
    box(kit.steel, along, 0.1, DOOR.height + 0.1, DOOR.width + 0.32, 0.2, 0.2);
    drawings.put(kit.hatch, kit.shapes.sill, at(along, 0.25, 0.002), side);
    // Shade at the foot of the door and its frame, where they meet the floor.
    shadeOn(drawings, kit, row, along, row.across(wall - 0.3), DOOR.width + 0.7, 0.8);
    // The dock lamp beside the door, on an arm swung in, and the lights that tell the driver to wait or go.
    const lamp = along + DOOR.width / 2 + 0.55;
    box(kit.dark, lamp, 0.45, 2.45, 0.05, 0.9, 0.05);
    box(kit.lampHousing, lamp, 0.95, 2.4, 0.22, 0.2, 0.2);
    box(kit.lampLight, lamp, 0.95, 2.29, 0.16, 0.14, 0.01);
    box(kit.dark, lamp, 0.06, 1.6, 0.18, 0.1, 0.42);
    box(kit.signalRed, lamp, 0.115, 1.7, 0.1, 0.01, 0.1);
    box(kit.signalGreen, lamp, 0.115, 1.5, 0.1, 0.01, 0.1);
    // The marked place, and the pallets waiting in it.
    const spot = { inset: 0.65 + PALLET.depth / 2 + 0.1, width: 2 * PALLET.width + 0.6, depth: PALLET.depth + 0.2 };
    for (const edge of [-1, 1]) {
      box(kit.paint, along + (edge * spot.width) / 2, spot.inset, 0.004, 0.08, spot.depth, 0.004);
      box(kit.paint, along, spot.inset + (edge * spot.depth) / 2, 0.004, spot.width + 0.08, 0.08, 0.004);
    }
    for (const offset of [-0.5, 0.5]) {
      if (random() < 0.2) continue;
      const place = at(along + offset, spot.inset, 0);
      shadeOn(drawings, kit, row, along + offset, row.across(wall - spot.inset), PALLET.width + 0.35, PALLET.depth + 0.35);
      const kind = Math.floor(random() * rack.shapes.loads.length);
      drawings.put(rack.wood, rack.shapes.pallet, place, side, woods[Math.floor(random() * woods.length)]);
      drawings.put(rack.carton, rack.shapes.loads[kind], place, side, palette[Math.floor(random() * palette.length)]);
      drawings.put(rack.film, rack.shapes.films[kind], place, side);
    }
  }
}

/**
 * A gate in the wall on `row`'s side, `wall` from the middle and `length` long: a wide opening with
 * no door, for forklifts and people, in the bay nearest the middle, so it never cuts a column. A
 * steel frame stands round it, its posts striped with a bollard in front of each, and a lane runs
 * from the aisle line, `aisle` from the middle, out through it onto the yard, with a crossing for
 * people painted across it. Says where its opening is, for the wall to leave it.
 */
export function gateRow(drawings: Drawings, kit: HallKit, row: Row, wall: number, length: number, aisle: number): Opening {
  const bays = Math.ceil(length / BAY);
  const pitch = length / bays;
  const along = -length / 2 + (Math.floor(bays / 2) + 0.5) * pitch;
  // Room for the posts and the columns' guards on both sides.
  const width = Math.min(GATE.width, pitch - 1.2);
  const inside = wall - aisle;
  const { at, box } = onWall(drawings, row, wall);
  for (const edge of [-1, 1]) {
    const post = along + (edge * (width + GATE.post)) / 2;
    box(kit.steel, post, 0.15, (GATE.height + 0.3) / 2, GATE.post, 0.3, GATE.height + 0.3);
    drawings.put(kit.guard, kit.shapes.gatePost, at(post, 0.15, 0), row.side);
    drawings.put(kit.guard, kit.shapes.bollard, at(post, 0.6, 0), row.side);
    box(kit.dark, post, 0.6, 0.006, 0.26, 0.26, 0.012);
    // One patch under the post and the bollard in front of it.
    shadeOn(drawings, kit, row, post, row.across(wall - 0.4), GATE.post + 0.6, 1.1);
    box(kit.paint, along + edge * (width / 2 - 0.15), (inside - YARD.lines) / 2, 0.004, 0.12, inside + YARD.lines, 0.004);
  }
  box(kit.steel, along, 0.15, GATE.height + 0.15, width + 2 * GATE.post, 0.3, 0.3);
  for (let inset = 0.45; inset < inside - 0.2; inset += 0.6) box(kit.paint, along, inset, 0.004, width - 0.6, 0.3, 0.004);
  drawings.put(kit.yard, kit.shapes.yard, at(along, -(RIM + YARD.depth / 2), 0), row.side);
  return { along, width, height: GATE.height };
}
