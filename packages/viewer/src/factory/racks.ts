import { stageFactory } from "@kinemate/design/tokens";
import type { FactorySide, Fill } from "@kinemate/schema";
import { type BufferGeometry, Color, DoubleSide, type Material, type Matrix4, MeshStandardMaterial, Vector3 } from "three";
import { type HallKit, shadeOn } from "./hall.ts";
import { filmShape, LOAD_HEIGHTS, loadShape, palletShape } from "./pallets.ts";
import { bar, boxAt, type Copies, type Drawings, merge, metric, metricPlane, placed, unit } from "./shapes.ts";
import { type Patterns, seeded, TILE } from "./textures.ts";

// Pallet racks as in a real warehouse: frames of two C-profile uprights, slotted on their faces,
// joined by horizontal and diagonal braces, on base plates bolted to the floor; orange step beams
// with welded end connectors, and a wire deck on support channels on each level; three EUR pallets
// a bay, most with a load of cartons, some wrapped in film; a yellow guard at the foot of each
// upright on the aisle, and a striped barrier at each end of the row.

/** A rack, in metres: the bay's pitch along the row, the frame's depth, the height of each level, and its gap to the wall. */
export const RACK = { bay: 2.79, depth: 1.1, level: 1.75, wall: 0.8, upright: { width: 0.09, deep: 0.07 } };
/** A step beam: how high and deep it is, and the step on its inner side that the deck sits in. */
const BEAM = { high: 0.11, deep: 0.05, step: 0.025 };
/** How likely a pallet place holds a pallet, and how likely a pallet holds a load. */
const FULL: Record<Fill, { pallet: number; load: number }> = { empty: { pallet: 0.08, load: 0 }, half: { pallet: 0.6, load: 0.8 }, full: { pallet: 0.95, load: 0.95 } };
/** How likely a load is wrapped in film. */
const WRAPPED = 0.35;

/** Which way each side lies from the middle. */
export const TOWARD: Record<FactorySide, { x: number; y: number }> = { left: { x: -1, y: 0 }, right: { x: 1, y: 0 }, back: { x: 0, y: 1 }, front: { x: 0, y: -1 } };
export const SIDES = Object.keys(TOWARD) as FactorySide[];

/**
 * An upright `height` tall, standing on its foot: a C profile whose slotted face looks to -Y and
 * whose open side, with its two lips, looks to +Y, toward the braces.
 */
function uprightShape(height: number) {
  const { width, deep } = RACK.upright;
  const sheet = 0.004;
  const z = height / 2;
  return merge([
    placed(metric(width, sheet, height, TILE.slots), 0, -deep / 2 + sheet / 2, z),
    ...[-1, 1].map((side) => placed(metric(sheet, deep, height, TILE.slots), (side * (width - sheet)) / 2, 0, z)),
    ...[-1, 1].map((side) => placed(metric(0.016, sheet, height, 1), side * (width / 2 - 0.008), deep / 2 - sheet / 2, z)),
  ]);
}

/** A step beam `length` long, its top at Z = 0, with its step on the +Y side and a connector at each end. */
function beamShape(length: number) {
  const ends = [-1, 1].map((end) => placed(metric(0.035, BEAM.deep + 0.006, 0.19, 1), end * (length / 2 - 0.0175), 0, -0.1));
  return merge([
    placed(metric(length - 0.07, BEAM.deep, BEAM.high - BEAM.step, 1), 0, 0, -(BEAM.high + BEAM.step) / 2),
    placed(metric(length - 0.07, BEAM.deep - BEAM.step, BEAM.step, 1), 0, -BEAM.step / 2, -BEAM.step / 2),
    ...ends,
  ]);
}

/** The materials and shapes every rack row shares, made once a factory for each number of levels: its uprights are as tall as `levels` levels need. */
export function rackKit(patterns: Patterns, levels: number) {
  const height = (levels - 1) * RACK.level + 1.3;
  return {
    levels,
    height,
    upright: new MeshStandardMaterial({ color: stageFactory.upright, map: patterns.slots, roughness: 0.42, metalness: 0.35 }),
    brace: new MeshStandardMaterial({ color: stageFactory.upright, roughness: 0.45, metalness: 0.35 }),
    beam: new MeshStandardMaterial({ color: stageFactory.beam, roughness: 0.38, metalness: 0.3 }),
    zinc: new MeshStandardMaterial({ color: stageFactory.zinc, roughness: 0.4, metalness: 0.8 }),
    deck: new MeshStandardMaterial({ color: stageFactory.zinc, alphaMap: patterns.mesh, alphaTest: 0.5, roughness: 0.4, metalness: 0.8, side: DoubleSide }),
    guard: new MeshStandardMaterial({ color: stageFactory.white, map: patterns.stripes, roughness: 0.5, metalness: 0.2 }),
    wood: new MeshStandardMaterial({ color: stageFactory.white, map: patterns.wood, roughness: 0.88, vertexColors: true }),
    carton: new MeshStandardMaterial({ color: stageFactory.white, map: patterns.carton, roughness: 0.8 }),
    film: new MeshStandardMaterial({ color: stageFactory.film, transparent: true, opacity: 0.22, roughness: 0.08, metalness: 0, depthWrite: false, side: DoubleSide }),
    shapes: {
      upright: uprightShape(height),
      beam: beamShape(RACK.bay - RACK.upright.width),
      deck: metricPlane(RACK.bay - RACK.upright.width - 0.02, RACK.depth - 0.04, TILE.mesh),
      pallet: palletShape(),
      loads: LOAD_HEIGHTS.map(loadShape),
      films: LOAD_HEIGHTS.map(filmShape),
      guard: metric(0.12, RACK.depth + 0.25, 0.4, TILE.stripes),
      footGuard: placed(metric(0.16, 0.08, 0.4, TILE.stripes), 0, 0, 0.2),
    },
  };
}
export type RackKit = ReturnType<typeof rackKit>;

/** Where things stand along a row of furniture on one side of the hall, and how they face. */
export type Row = {
  side: FactorySide;
  /** The place `along` the row and `across` it, from the middle of the hall, at height z. */
  at(along: number, across: number, z: number): Vector3;
  /**
   * The place of a shape whose X runs along the row and Y across it, with its centre `along`,
   * `across` and at z, its -Y side facing the machine, or the wall with `face` "wall".
   */
  place(along: number, across: number, z: number, sx?: number, sy?: number, sz?: number, face?: "machine" | "wall"): Matrix4;
  /** The place across the row `distance` out from the middle, toward the wall. */
  across(distance: number): number;
};

/** The row on `side` of the hall. */
export function rowOn(side: FactorySide): Row {
  const { x: towardX, y: towardY } = TOWARD[side];
  const alongX = towardX === 0;
  const out = alongX ? towardY : towardX;
  const at = (along: number, across: number, z: number) => (alongX ? new Vector3(along, across, z) : new Vector3(across, along, z));
  /** Whether a shape's -Y looks away from the machine unless it is turned around. */
  const backward = alongX ? out < 0 : out > 0;
  return {
    side,
    at,
    place: (along, across, z, sx = 1, sy = 1, sz = 1, face = "machine") => {
      const { x, y } = at(along, across, z);
      const turned = (face === "machine") === backward;
      return boxAt(x, y, z, sx, sy, sz, (alongX ? 0 : Math.PI / 2) + (turned ? Math.PI : 0));
    },
    across: (distance) => out * distance,
  };
}

/** How many whole bays of `pitch` fit in `length`, and where the first starts, from the middle. */
export function baysIn(length: number, pitch: number) {
  const bays = Math.max(1, Math.floor(length / pitch));
  return { bays, start: -(bays * pitch) / 2 };
}

/**
 * The racks on `row`, their front `front` from the middle, running `length` along the wall, with
 * as many levels of pallets as the kit is built for: the first on the floor, the others on beams.
 */
export function rackRow(drawings: Drawings, hall: HallKit, kit: RackKit, row: Row, front: number, length: number, fill: Fill) {
  const { side } = row;
  const put = (material: Material, shape: BufferGeometry, place: Matrix4, colour?: Color) => drawings.put(material, shape, place, side, colour);
  const near = row.across(front);
  const far = row.across(front + RACK.depth);
  const middle = (near + far) / 2;
  const { levels } = kit;
  const tops = Array.from({ length: levels }, (_, level) => level * RACK.level);
  const { bays, start } = baysIn(length, RACK.bay);
  const random = seeded(17 + SIDES.indexOf(side) * 7 + levels);
  const cartons = stageFactory.boxes.map((hex) => new Color(hex));
  const woods = stageFactory.woods.map((hex) => new Color(hex));
  const { pallet: palletShare, load: loadShare } = FULL[fill];
  shadeOn(drawings, hall, row, start + (bays * RACK.bay) / 2, middle, bays * RACK.bay + 0.4, RACK.depth + 0.4);

  for (let bay = 0; bay <= bays; bay++) {
    const along = start + bay * RACK.bay;
    for (const [across, face] of [
      [near, "machine"],
      [far, "wall"],
    ] as const) {
      put(kit.upright, kit.shapes.upright, row.place(along, across, 0, 1, 1, 1, face));
      put(kit.zinc, unit, row.place(along, across, 0.004, 0.16, 0.13, 0.008));
      for (const bolt of [-0.05, 0.05]) put(kit.zinc, unit, row.place(along + bolt, across, 0.015, 0.022, 0.022, 0.016));
    }
    put(kit.guard, kit.shapes.footGuard, row.place(along, row.across(front - 0.1), 0));
    // The frame's braces: a horizontal one near the floor and near the top, a zigzag between.
    const braces: Copies = [];
    for (const z of [0.15, kit.height - 0.12]) bar(braces, row.at(along, near, z), row.at(along, far, z), 0.035);
    for (let z = 0.15, toFar = true; z < kit.height - 0.9; z += 0.9, toFar = !toFar) bar(braces, row.at(along, toFar ? near : far, z), row.at(along, toFar ? far : near, z + 0.9), 0.03);
    for (const brace of braces) put(kit.brace, unit, brace);
    if (bay === bays) continue;
    const centre = along + RACK.bay / 2;
    for (const [level, top] of tops.entries()) {
      if (level > 0) {
        put(kit.beam, kit.shapes.beam, row.place(centre, near, top, 1, 1, 1, "machine"));
        put(kit.beam, kit.shapes.beam, row.place(centre, far, top, 1, 1, 1, "wall"));
        put(kit.deck, kit.shapes.deck, row.place(centre, middle, top - 0.02));
        for (const offset of [-0.9, 0, 0.9]) put(kit.zinc, unit, row.place(centre + offset, middle, top - 0.035, 0.03, RACK.depth - 0.06, 0.03));
      }
      for (const offset of [-0.9, 0, 0.9]) {
        const hasPallet = random() < palletShare;
        const hasLoad = random() < loadShare;
        const kind = Math.floor(random() * LOAD_HEIGHTS.length);
        const wrapped = random() < WRAPPED;
        const carton = cartons[Math.floor(random() * cartons.length)];
        const wood = woods[Math.floor(random() * woods.length)];
        // Pallets never stand exactly in line.
        const nudge = (random() - 0.5) * 0.04;
        if (!hasPallet) continue;
        const place = row.place(centre + offset + nudge, middle + (random() - 0.5) * 0.03, level > 0 ? top - 0.02 : 0);
        put(kit.wood, kit.shapes.pallet, place, wood);
        if (!hasLoad) continue;
        put(kit.carton, kit.shapes.loads[kind], place, carton);
        if (wrapped) put(kit.film, kit.shapes.films[kind], place);
      }
    }
  }
  for (const end of [start - 0.25, start + bays * RACK.bay + 0.25]) put(kit.guard, kit.shapes.guard, row.place(end, middle, 0.2));
}
