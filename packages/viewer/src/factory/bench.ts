import { stageFactory } from "@kinemate/design/tokens";
import type { Fill } from "@kinemate/schema";
import { BoxGeometry, type BufferGeometry, Color, CylinderGeometry, ExtrudeGeometry, type Material, Matrix4, MeshStandardMaterial, PlaneGeometry, Quaternion, Shape, Vector2, Vector3 } from "three";
import { type HallKit, shadeOn } from "./hall.ts";
import { CABINET, cabinet } from "./cabinet.ts";
import { baysIn, type Row } from "./racks.ts";
import { boxAt, type Drawings, merge, metric, painted, placed, unit } from "./shapes.ts";
import { type Patterns, seeded, TILE } from "./textures.ts";

// An industrial workbench, as in a catalogue: a base of blue-grey square steel tube on levelling
// feet, with low stretchers, a back rail and a foot rest with a rubber tread; a light grey worktop
// with an anti-static mat; a three-drawer pedestal hanging under the right of it; and an aluminium
// profile frame on the back, 2 m high, with a shelf, a pegboard of tools, a rail of small parts
// bins, a power strip and an LED light on arms over the worktop.
//
// A bench is a few drawings, each many copies: its painted body, its profiles, its pegboard, the
// bins and each kind of tool. The holes in the pegboard and the slots in the profiles are pictures.
// In a bench's own frame X runs along the row, -Y faces the machine, and Z is up from the floor.

/** A workbench, in metres: its worktop's width, depth, height and thickness, its frame's height, and the pitch along a row. */
const BENCH = { width: 1.5, depth: 0.75, top: 0.9, thick: 0.06, frame: 2.02, pitch: 1.7 };
/** The square tube of the base, and the aluminium profile of the frame. */
const TUBE = 0.06;
const PROFILE = 0.045;
/** A parts bin: how wide, deep and high it is, and how high its front is. */
const BIN = { wide: 0.135, deep: 0.16, high: 0.12, low: 0.06 };
/** How likely a bin's place holds a bin, and a tool's place a tool, by how full the benches are. */
const STOCKED: Record<Fill, { bins: number; tools: number }> = { empty: { bins: 0, tools: 0.15 }, half: { bins: 0.6, tools: 0.6 }, full: { bins: 1, tools: 1 } };

const { width, depth, top, thick, frame } = BENCH;
/** Where the base's legs stand: across the row, and the front and back legs' depth. */
const LEG = { x: width / 2 - 0.03 - TUBE / 2, front: -depth / 2 + 0.05 + TUBE / 2, back: depth / 2 - TUBE / 2 };
/** Where the frame's uprights stand, just behind the worktop, and the front of the arms over it. */
/** The uprights are a double profile, twice as deep as wide; the pegboard stands in the slot of their front half, at `y`. */
const UPRIGHT = { x: width / 2 - 0.03 - PROFILE / 2, y: depth / 2 + PROFILE / 2, front: depth / 2, middle: depth / 2 + PROFILE };
const ARM = -0.08;
/** The heights of the pegboard, the shelf, the bins and the hanging tools. */
const PEGBOARD = { low: 1.04, high: 1.52 };
const SHELF = 1.605;
const BINS = 1.04;
const RACK = 1.36;
/** How high the levelling feet lift the legs. */
const FOOT = 0.05;
/** The LED light over the worktop: its length, depth and height, the gap under the beam it hangs from, and its middle's height. */
const LAMP_SIZE = { long: 1.0, deep: 0.085, high: 0.055, gap: 0.012 };
const LAMP = { ...LAMP_SIZE, z: BENCH.frame - PROFILE - LAMP_SIZE.gap - LAMP_SIZE.high / 2 };
/** A shelf bracket: a blue-grey triangle plate, how far it reaches under the shelf and how far down the upright. */
const GUSSET = { reach: 0.25, drop: 0.17, thick: 0.008 };

/** Where the spanners hang on the pegboard, and the loose screwdrivers beside them, across the bench. */
const SPANNERS = [-0.53, -0.37, 0.17, 0.215];
const SCREWDRIVERS = [-0.44, -0.3, -0.19, -0.13, -0.07, -0.01, 0.33, 0.39, 0.45];
/** The bins on the rail: where each hangs across the bench, and its colour: blue, red or yellow. */
const BIN_PLACES = [
  [-0.535, 0],
  [-0.39, 0],
  [0.105, 1],
  [0.25, 1],
  [0.395, 2],
  [0.54, 2],
] as const;
/** Screwdrivers lying on the mat: across, along the bench, and how far each is turned. */
const ON_MAT = [
  [-0.28, -0.1, 0.15],
  [0.22, 0.02, -0.3],
  [-0.02, -0.2, 2.9],
] as const;

const UP = new Vector3(0, 0, 1);
const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
const tone = (hex: string, shade = 1) => new Color(hex).multiplyScalar(shade);

/** A shape built along Z, centred on its middle, laid from `from` to `to`. */
function laid(shape: BufferGeometry, from: Vector3, to: Vector3) {
  const direction = to.clone().sub(from).normalize();
  return shape.applyMatrix4(new Matrix4().compose(from.clone().lerp(to, 0.5), new Quaternion().setFromUnitVectors(UP, direction), new Vector3(1, 1, 1)));
}

/** An upright cylinder `radius` round and `height` tall, its centre at x, y, z, with `sides` sides. */
const cylinder = (radius: number, height: number, x: number, y: number, z: number, sides = 12) => placed(new CylinderGeometry(radius, radius, height, sides).rotateX(Math.PI / 2), x, y, z);

/** `outline`, drawn with its X along Y and its Y along Z, made `thick` across X from X = 0: a plate standing sideways. */
const sideways = (outline: Shape, thick: number) => new ExtrudeGeometry(outline, { depth: thick, bevelEnabled: false }).rotateX(Math.PI / 2).rotateZ(Math.PI / 2);

/** A shelf bracket: a triangle plate whose top corner is at the origin, under the shelf against the upright, reaching toward -Y. */
function gussetShape() {
  const { reach, drop, thick } = GUSSET;
  const outline = new Shape();
  outline.moveTo(0, 0);
  outline.lineTo(-reach, 0);
  outline.lineTo(-reach, -0.025);
  outline.lineTo(0, -drop);
  outline.closePath();
  return sideways(outline, thick).translate(-thick / 2, 0, 0);
}

/** Pieces of one shape, each painted its own colour, merged when done. */
class Painted {
  readonly pieces: BufferGeometry[] = [];
  add(shape: BufferGeometry, colour: Color) {
    this.pieces.push(painted(shape, colour));
  }
  /** A box with its centre at x, y, z. */
  box(colour: Color, x: number, y: number, z: number, sx: number, sy: number, sz: number) {
    this.add(placed(new BoxGeometry(sx, sy, sz), x, y, z), colour);
  }
  shape = () => merge(this.pieces);
}

/** Everything on a bench that is painted, plastic or rubber, and never changes: one shape, its colours in its corners. */
function bodyShape() {
  const body = new Painted();
  const paint = tone(stageFactory.benchFrame);
  const sheet = tone(stageFactory.benchSheet);
  const black = tone(stageFactory.bumper);
  const zinc = tone(stageFactory.zinc);
  const aluminium = tone(stageFactory.aluminium);
  const under = top - thick;
  const legsApart = 2 * LEG.x - TUBE;
  const middle = (LEG.front + LEG.back) / 2;
  const legsDeep = LEG.back - LEG.front - TUBE;

  // The base: legs on levelling feet, a frame under the top, a wide back rail, low stretchers and the foot rest.
  for (const x of [-LEG.x, LEG.x]) {
    for (const y of [LEG.front, LEG.back]) {
      body.box(paint, x, y, (FOOT + under) / 2, TUBE, TUBE, under - FOOT);
      body.add(cylinder(0.032, 0.016, x, y, 0.008), black);
      body.add(cylinder(0.024, 0.006, x, y, 0.019), zinc);
      body.add(cylinder(0.009, FOOT - 0.022, x, y, (0.022 + FOOT) / 2), zinc);
      body.box(paint, x, y, FOOT - 0.002, TUBE + 0.006, TUBE + 0.006, 0.004);
    }
    body.box(paint, x, middle, under - 0.0325, 0.04, legsDeep, 0.065);
    body.box(paint, x, middle, 0.18, 0.04, legsDeep, 0.04);
  }
  for (const y of [LEG.front, LEG.back]) body.box(paint, 0, y, under - 0.0325, legsApart, 0.03, 0.065);
  // The back rail is a plate bolted onto the back of the legs, a little wider than them.
  const plate = { y: LEG.back + TUBE / 2 + 0.012, z: 0.69, wide: 2 * LEG.x + TUBE + 0.02, high: 0.13 };
  body.box(paint, 0, plate.y, plate.z, plate.wide, 0.024, plate.high);
  for (const x of [-LEG.x, LEG.x]) for (const dz of [-0.045, 0.045]) body.add(placed(new CylinderGeometry(0.008, 0.008, 0.006, 10), x, plate.y + 0.015, plate.z + dz), zinc);
  body.box(paint, 0, LEG.back, 0.18, legsApart, 0.04, 0.04);
  body.box(paint, 0, -0.08, 0.18, legsApart, 0.05, 0.04);
  body.box(black, 0, -0.08, 0.205, 1.0, 0.1, 0.01);
  for (const rib of [-0.033, -0.011, 0.011, 0.033]) body.box(black, 0, -0.08 + rib, 0.212, 1.0, 0.01, 0.005);

  // The worktop with its darker edge, the mat on it, and the maker's plate under its front.
  body.box(tone(stageFactory.benchTop), 0, 0, top - thick / 2, width, depth, thick);
  body.box(tone(stageFactory.benchTop, 0.86), 0, -depth / 2 - 0.002, top - thick / 2, width + 0.004, 0.004, thick);
  for (const end of [-1, 1]) body.box(tone(stageFactory.benchTop, 0.86), end * (width / 2 + 0.002), 0, top - thick / 2, 0.004, depth, thick);
  body.box(tone(stageFactory.benchMat), 0, -0.06, top + 0.002, 0.9, 0.46, 0.004);
  body.box(zinc, 0.6, LEG.front - 0.016, under - 0.03, 0.09, 0.002, 0.03);

  // The pedestal under the right of the worktop: a lock in its top band, three drawers with handles.
  const pedestal = { x: 0.42, wide: 0.5, front: LEG.front - TUBE / 2, low: 0.37, high: under - 0.065 };
  body.box(tone(stageFactory.benchSheet, 0.9), pedestal.x, pedestal.front + 0.225, (pedestal.low + pedestal.high) / 2, pedestal.wide, 0.45, pedestal.high - pedestal.low);
  body.box(zinc, pedestal.x, pedestal.front - 0.002, pedestal.high - 0.02, 0.022, 0.004, 0.022);
  body.box(black, pedestal.x, pedestal.front - 0.0045, pedestal.high - 0.02, 0.004, 0.002, 0.01);
  let drawer = pedestal.high - 0.04;
  for (const high of [0.115, 0.12, 0.11]) {
    const y = pedestal.front - 0.006;
    body.box(sheet, pedestal.x, y, drawer - high / 2, pedestal.wide - 0.02, 0.012, high - 0.006);
    body.box(tone(stageFactory.benchSheet, 0.35), pedestal.x, y - 0.0065, drawer - 0.022, pedestal.wide - 0.07, 0.002, 0.014);
    body.box(aluminium, pedestal.x, y - 0.011, drawer - 0.015, pedestal.wide - 0.06, 0.01, 0.007);
    drawer -= high;
  }

  // The frame's black end caps, the hangers and housing of the LED light, and the power strip.
  for (const end of [-1, 1]) {
    body.box(black, end * UPRIGHT.x, UPRIGHT.middle, frame + 0.004, PROFILE, 2 * PROFILE, 0.008);
    body.box(black, end * UPRIGHT.x, UPRIGHT.middle, 0.01, PROFILE + 0.01, 2 * PROFILE + 0.01, 0.02);
    body.box(black, end * (UPRIGHT.x + PROFILE / 2 + 0.004), ARM - PROFILE / 2, frame - PROFILE / 2, 0.008, PROFILE, PROFILE);
    body.box(zinc, end * 0.4, ARM - PROFILE / 2, frame - PROFILE - LAMP.gap / 2, 0.01, 0.01, LAMP.gap);
    body.box(tone(stageFactory.aluminium, 0.8), end * (LAMP.long / 2 - 0.006), ARM - PROFILE / 2, LAMP.z, 0.012, LAMP.deep + 0.002, LAMP.high + 0.002);
  }
  body.box(aluminium, 0, ARM - PROFILE / 2, LAMP.z, LAMP.long - 0.02, LAMP.deep, LAMP.high);
  body.box(tone(stageFactory.benchSheet, 0.97), 0, UPRIGHT.y, (top + PEGBOARD.low - PROFILE) / 2, 2 * (UPRIGHT.x - PROFILE / 2), 0.01, PEGBOARD.low - PROFILE - top);
  const strip = UPRIGHT.front - 0.025;
  body.box(tone(stageFactory.benchSheet, 0.94), 0, strip, 0.96, 2 * (UPRIGHT.x - PROFILE / 2), 0.05, 0.07);
  for (let socket = 0; socket < 5; socket++) body.box(black, -0.55 + socket * 0.275, strip - 0.026, 0.96, 0.055, 0.004, 0.044);

  // The shelf on its blue-grey brackets: a triangle plate on each upright, folded over at its top and its back.
  const shelf = { front: 0.075, deep: UPRIGHT.front - 0.075 };
  body.box(sheet, 0, shelf.front + shelf.deep / 2, SHELF - 0.0125, 2 * UPRIGHT.x + 0.065, shelf.deep, 0.025);
  body.box(tone(stageFactory.benchSheet, 0.96), 0, shelf.front - 0.0015, SHELF - 0.03, 2 * UPRIGHT.x + 0.065, 0.003, 0.06);
  for (const y of [shelf.front + 0.02, UPRIGHT.front - 0.02]) body.box(paint, 0, y, SHELF - 0.04, 2 * UPRIGHT.x - PROFILE, 0.03, 0.03);
  for (const end of [-1, 1]) {
    const x = end * UPRIGHT.x;
    const under = SHELF - 0.025;
    body.add(placed(gussetShape(), x, UPRIGHT.front, under), paint);
    body.box(paint, x, UPRIGHT.front - GUSSET.reach / 2, under - 0.002, 0.03, GUSSET.reach, 0.004);
    body.box(paint, x, UPRIGHT.front - 0.003, under - GUSSET.drop / 2, 0.03, 0.006, GUSSET.drop);
  }

  // The racks that hold screwdrivers, and the hooks for spanners, on the pegboard.
  for (const [x, wide] of [
    [-0.1, 0.26],
    [0.395, 0.25],
  ]) {
    body.box(black, x, UPRIGHT.y - 0.025, RACK, wide, 0.04, 0.025);
  }
  for (const x of SPANNERS) body.box(zinc, x, UPRIGHT.y - 0.02, PEGBOARD.high - 0.03, 0.004, 0.04, 0.004);
  return body.shape();
}

/** An aluminium profile `size` by `deep` from `from` to `to`, a slot pictured down each face for every 45 mm of its width. */
function profile(from: Vector3, to: Vector3, size = PROFILE, deep = size) {
  const shape = new BoxGeometry(size, deep, from.distanceTo(to));
  const { position, normal, uv } = shape.attributes;
  for (let at = 0; at < uv.count; at++) {
    const across = normal.getX(at) !== 0 ? position.getY(at) + deep / 2 : normal.getY(at) !== 0 ? position.getX(at) + size / 2 : 0;
    uv.setXY(at, across / PROFILE, position.getZ(at));
  }
  return laid(shape, from, to);
}

/**
 * A brace of profile `thick` deep and `wide` across X, at `x`, from the upright's front face at `from` up to the arm's
 * underside at `to`. Its ends are cut on the slant, so one sits flat on the upright and the other flat under the arm.
 */
function brace(x: number, from: Vector3, to: Vector3, thick: number, wide: number) {
  const along = to.clone().sub(from).normalize();
  const across = new Vector3(0, -along.z, along.y);
  const onUpright = (edge: number) => from.clone().addScaledVector(across, edge).addScaledVector(along, (-across.y * edge) / along.y);
  const underArm = (edge: number) => from.clone().addScaledVector(across, edge).addScaledVector(along, (to.z - from.z - across.z * edge) / along.z);
  const outline = new Shape([onUpright(-thick / 2), underArm(-thick / 2), underArm(thick / 2), onUpright(thick / 2)].map((corner) => new Vector2(corner.y, corner.z)));
  const shape = sideways(outline, wide).translate(x - wide / 2, 0, 0);
  const { position, normal, uv } = shape.attributes;
  const at = new Vector3();
  for (let index = 0; index < uv.count; index++) {
    at.fromBufferAttribute(position, index).sub(from);
    const side = Math.abs(normal.getX(index)) > 0.5 ? at.dot(across) + thick / 2 : at.x + wide / 2 - x;
    uv.setXY(index, side / PROFILE, at.dot(along));
  }
  return shape;
}

/** The frame: two uprights, arms with braces and a beam over the worktop, and the rails around the pegboard. */
function frameShape() {
  const pieces: BufferGeometry[] = [];
  const inner = UPRIGHT.x - PROFILE / 2;
  const beam = frame - PROFILE / 2;
  for (const end of [-1, 1]) {
    const x = end * UPRIGHT.x;
    pieces.push(profile(v(x, UPRIGHT.middle, 0.02), v(x, UPRIGHT.middle, frame), PROFILE, 2 * PROFILE));
    pieces.push(profile(v(x, UPRIGHT.front, beam), v(x, ARM, beam)));
    // One brace under the arm, from the upright to about a third of the way along it.
    pieces.push(brace(x, v(x, UPRIGHT.front, frame - 0.26), v(x, UPRIGHT.front - 0.17, frame - PROFILE), PROFILE * 0.8, PROFILE * 0.8));
  }
  pieces.push(profile(v(-UPRIGHT.x - PROFILE / 2, ARM - PROFILE / 2, beam), v(UPRIGHT.x + PROFILE / 2, ARM - PROFILE / 2, beam)));
  for (const z of [PEGBOARD.low - PROFILE / 2, PEGBOARD.high + PROFILE / 2]) pieces.push(profile(v(-inner, UPRIGHT.y, z), v(inner, UPRIGHT.y, z)));
  // The rail the bins hang on, in front of the lowest rail.
  pieces.push(profile(v(-inner, UPRIGHT.front - 0.008, BINS + BIN.high - 0.01), v(inner, UPRIGHT.front - 0.008, BINS + BIN.high - 0.01), 0.016));
  return merge(pieces);
}

/** A small parts bin, its back at Y = 0 and its open front toward -Y: sloped sides, a low front with a label lip, and a lip that hooks on the rail. */
function binShape() {
  const { wide, deep, high, low } = BIN;
  const wall = 0.003;
  const outline = new Shape();
  outline.moveTo(-deep, 0);
  outline.lineTo(0, 0);
  outline.lineTo(0, high);
  outline.lineTo(-deep * 0.45, high);
  outline.lineTo(-deep, low);
  outline.closePath();
  const side = (x: number) => sideways(outline, wall).translate(x, 0, 0);
  return merge([
    side(-wide / 2),
    side(wide / 2 - wall),
    placed(new BoxGeometry(wide, wall, high), 0, -wall / 2, high / 2),
    placed(new BoxGeometry(wide, deep, wall), 0, -deep / 2, wall / 2),
    placed(new BoxGeometry(wide, wall, low), 0, -deep + wall / 2, low / 2),
    placed(new BoxGeometry(wide * 0.7, 0.012, 0.022), 0, -deep - 0.006, low - 0.014),
    placed(new BoxGeometry(wide * 0.8, 0.012, 0.008), 0, 0.006, high - 0.004),
  ]);
}

/** The small parts in a bin, pictured on a slope that rises toward the bin's back, as a heap does. */
function partsShape() {
  const { wide, deep } = BIN;
  const [front, back] = [0.05, 0.085];
  const run = deep - 0.012;
  return new PlaneGeometry(wide - 0.008, Math.hypot(run, back - front))
    .rotateX(Math.atan2(back - front, run))
    .translate(0, -0.006 - run / 2, (front + back) / 2);
}

/** A screwdriver along Z, its tip at Z = 0: a steel shaft, and a black handle with a yellow grip and an orange collar. */
function screwdriverShape() {
  const tool = new Painted();
  tool.box(tone(stageFactory.zinc), 0, 0, 0.055, 0.005, 0.005, 0.11);
  tool.add(cylinder(0.01, 0.012, 0, 0, 0.116, 6), tone(stageFactory.beam));
  tool.add(cylinder(0.012, 0.04, 0, 0, 0.142, 6), tone(stageFactory.safety));
  tool.add(cylinder(0.014, 0.05, 0, 0, 0.187, 6), tone(stageFactory.bumper));
  return tool.shape();
}

/** A combination spanner along Z, its foot at Z = 0: a ring end below, an open end above. */
function spannerShape() {
  const tool = new Painted();
  const steel = tone(stageFactory.zinc, 0.6);
  tool.box(steel, 0, 0, 0.095, 0.016, 0.006, 0.13);
  tool.box(steel, 0, 0, 0.016, 0.03, 0.005, 0.03);
  for (const x of [-0.012, 0.012]) tool.box(steel, x, 0, 0.18, 0.008, 0.005, 0.03);
  tool.box(steel, 0, 0, 0.165, 0.032, 0.005, 0.012);
  return tool.shape();
}

/** The materials and shapes every bench shares, made once a hall. */
export function benchKit(patterns: Patterns) {
  return {
    body: new MeshStandardMaterial({ color: stageFactory.white, vertexColors: true, roughness: 0.55, metalness: 0.15 }),
    profile: new MeshStandardMaterial({ color: stageFactory.aluminium, map: patterns.profile, roughness: 0.35, metalness: 0.65 }),
    // The holes are cut out of its picture, so the board lets you see through them.
    pegboard: new MeshStandardMaterial({ color: stageFactory.pegboard, map: patterns.pegboard, alphaTest: 0.5, roughness: 0.6, metalness: 0.1 }),
    plastic: new MeshStandardMaterial({ color: stageFactory.white, roughness: 0.6 }),
    parts: new MeshStandardMaterial({ color: stageFactory.zinc, map: patterns.parts, roughness: 0.4, metalness: 0.6 }),
    shapes: {
      body: bodyShape(),
      frame: frameShape(),
      pegboard: metric(2 * (UPRIGHT.x - PROFILE / 2), 0.008, PEGBOARD.high - PEGBOARD.low, TILE.pegboard),
      bin: binShape(),
      parts: partsShape(),
      screwdriver: screwdriverShape(),
      spanner: spannerShape(),
    },
  };
}

/** The red tool cabinet that stands in every fourth place of a row, `along` it, its front `front` from the middle. */
function toolCabinet(drawings: Drawings, kit: HallKit, row: Row, along: number, front: number) {
  const across = row.across(front + 0.05 + CABINET.depth / 2);
  cabinet(drawings, kit.cabinet, row.place(along, across, 0), row.side);
  shadeOn(drawings, kit, row, along, across, CABINET.width + 0.25, CABINET.depth + 0.25);
}

/**
 * Workbenches along `row`, their worktops' front `front` from the middle, facing the machine, and a
 * red tool cabinet every fourth place. `fill` sets how many bins hang on each bench and how many
 * tools are on it.
 */
export function benchRow(drawings: Drawings, kit: HallKit, row: Row, front: number, length: number, fill: Fill) {
  const { side } = row;
  const { bench, lampLight } = kit;
  const { bays, start } = baysIn(length, BENCH.pitch);
  const random = seeded(53 + side.length);
  const { bins, tools } = STOCKED[fill];
  const colours = stageFactory.bins.map((hex) => new Color(hex));
  for (let bay = 0; bay < bays; bay++) {
    const along = start + (bay + 0.5) * BENCH.pitch;
    if (bay % 4 === 3) {
      toolCabinet(drawings, kit, row, along, front);
      continue;
    }
    const place = row.place(along, row.across(front + depth / 2), 0);
    /** Puts `shape` in `material` at `local`, a place in the bench's own frame. */
    const put = (material: Material, shape: BufferGeometry, local: Matrix4, colour?: Color) => drawings.put(material, shape, place.clone().multiply(local), side, colour);
    put(bench.body, bench.shapes.body, new Matrix4());
    shadeOn(drawings, kit, row, along, row.across(front + depth / 2 + 0.03), width + 0.35, depth + 0.4);
    put(bench.profile, bench.shapes.frame, new Matrix4());
    put(bench.pegboard, bench.shapes.pegboard, boxAt(0, UPRIGHT.y, (PEGBOARD.low + PEGBOARD.high) / 2, 1, 1, 1));
    put(lampLight, unit, boxAt(0, ARM - PROFILE / 2, LAMP.z - LAMP.high / 2 - 0.002, LAMP.long - 0.04, LAMP.deep - 0.02, 0.004));
    for (const [x, colour] of BIN_PLACES) {
      if (random() >= bins) continue;
      const hung = boxAt(x, UPRIGHT.front - 0.016, BINS, 1, 1, 1);
      put(bench.plastic, bench.shapes.bin, hung, colours[colour]);
      put(bench.parts, bench.shapes.parts, hung);
    }
    for (const x of SPANNERS) if (random() < tools) put(bench.body, bench.shapes.spanner, boxAt(x, UPRIGHT.y - 0.035, PEGBOARD.high - 0.215, 1, 1, 1));
    for (const x of SCREWDRIVERS) if (random() < tools) put(bench.body, bench.shapes.screwdriver, boxAt(x, UPRIGHT.y - 0.025, RACK - 0.11, 1, 1, 1));
    for (const [x, y, turn] of ON_MAT) {
      if (random() >= tools * 0.8) continue;
      const lying = boxAt(x, y, top + 0.018, 1, 1, 1, turn).multiply(new Matrix4().makeRotationY(Math.PI / 2));
      put(bench.body, bench.shapes.screwdriver, lying);
    }
  }
}
