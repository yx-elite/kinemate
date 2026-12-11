import { BoxGeometry, type BufferGeometry, ExtrudeGeometry, Float32BufferAttribute, PlaneGeometry, Shape } from "three";
import { merge, metric, placed } from "./shapes.ts";
import { seeded, TILE } from "./textures.ts";

// A EUR pallet (EN 13698-1): 1200 by 800 mm and 144 mm high. Here its long side runs along Y, so
// in a rack it stands 800 mm wide along the beams and 1200 mm deep, a little over the frame's
// 1100 mm, as in a real rack. Its load is a stack of real cartons, 400 by 300 mm, a little apart.

export const PALLET = { width: 0.8, depth: 1.2, height: 0.144 };
/** A carton on a pallet: 400 by 300 mm, two across the pallet and four along it, with a gap between. */
const CARTON = { length: 0.4, width: 0.3, gap: 0.012 };

/** Moves a shape's picture by `u` and `v` metres, so two boards never show the same grain. */
function shifted(shape: BufferGeometry, u: number, v: number) {
  const uv = shape.getAttribute("uv");
  for (let at = 0; at < uv.count; at++) uv.setXY(at, uv.getX(at) + u, uv.getY(at) + v);
  return shape;
}

/** Paints a whole shape one shade: the pallet's wood colour is multiplied by it, so each board differs a little. */
function shaded(shape: BufferGeometry, shade: number) {
  const count = shape.getAttribute("position").count;
  shape.setAttribute("color", new Float32BufferAttribute(new Array(count * 3).fill(shade), 3));
  return shape;
}

/**
 * A board `length` long, `wide` across and `thick` high, lying along X with its centre at the
 * middle, its grain along its length. `cut` cuts its four corners off at 45°, as on a pallet's
 * outer boards.
 */
function boardShape(length: number, wide: number, thick: number, cut = 0) {
  const [x, y] = [length / 2, wide / 2];
  const outline = new Shape();
  outline.moveTo(-x + cut, -y);
  outline.lineTo(x - cut, -y);
  outline.lineTo(x, -y + cut);
  outline.lineTo(x, y - cut);
  outline.lineTo(x - cut, y);
  outline.lineTo(-x + cut, y);
  outline.lineTo(-x, y - cut);
  outline.lineTo(-x, -y + cut);
  outline.closePath();
  const board = new ExtrudeGeometry(outline, { depth: thick, bevelEnabled: false }).translate(0, 0, -thick / 2);
  // The extrusion's pictures are in metres: scaled so one picture covers TILE.wood, as on the boxes.
  const uv = board.getAttribute("uv");
  for (let at = 0; at < uv.count; at++) uv.setXY(at, uv.getX(at) / TILE.wood, uv.getY(at) / TILE.wood);
  return board;
}

/**
 * A EUR pallet, built as one: three bottom boards, nine blocks, three cross boards and five top
 * boards. Each board has its own grain and a slightly different shade, sits a millimetre or two
 * off its place as on a pallet nailed by hand, and the outer boards have their corners cut. Nail
 * heads show on the top boards over the cross boards.
 */
export function palletShape(): BufferGeometry {
  const random = seeded(3);
  const pieces: BufferGeometry[] = [];
  const board = 0.022;
  const block = 0.078;
  const rows = [-0.5275, 0, 0.5275];
  const columns = [-0.3275, 0, 0.3275];
  const wideOf = (at: number) => (at === 0 ? 0.145 : 0.1);
  const wobble = () => (random() - 0.5) * 0.003;
  /** A board along Y (`alongY`) or X, its centre at x, y, z. */
  const lay = (length: number, wide: number, alongY: boolean, x: number, y: number, z: number, cut = 0) => {
    const shape = shifted(boardShape(length, wide, board, cut), random() * 4, random() * 4);
    if (alongY) shape.rotateZ(Math.PI / 2);
    pieces.push(shaded(placed(shape, x + wobble(), y + wobble(), z, (random() - 0.5) * 0.006), 0.84 + random() * 0.2));
  };
  const top = board * 2.5 + block;
  for (const x of columns) lay(PALLET.depth, wideOf(x), true, x, 0, board / 2, x === 0 ? 0 : 0.012);
  for (const x of columns) {
    for (const y of rows) pieces.push(shaded(placed(shifted(metric(wideOf(x), wideOf(y), block, TILE.wood), random() * 4, random() * 4), x, y, board + block / 2), 0.74 + random() * 0.14));
  }
  for (const y of rows) lay(PALLET.width, wideOf(y), false, 0, y, board * 1.5 + block);
  const deck = [
    [-0.3275, 0.145],
    [-0.17, 0.1],
    [0, 0.145],
    [0.17, 0.1],
    [0.3275, 0.145],
  ];
  for (const [x, wide] of deck) lay(PALLET.depth, wide, true, x, 0, top, Math.abs(x) > 0.3 ? 0.012 : 0);
  // Nail heads, 8 mm across: three in a wide board and two in a narrow one, over each cross board.
  for (const [x, wide] of deck) {
    const across = wide > 0.12 ? [-0.045, 0, 0.045] : [-0.028, 0.028];
    for (const y of rows) {
      for (const [at, dx] of across.entries()) {
        const dy = (at % 2 === 0 ? -1 : 1) * wideOf(y) * 0.22;
        pieces.push(shaded(placed(new PlaneGeometry(0.008, 0.008), x + dx + wobble(), y + dy + wobble(), top + board / 2 + 0.0004), 0.22));
      }
    }
  }
  return merge(pieces);
}

/** How tall the loads on pallets are, in metres: two, three and four layers of cartons. */
export const LOAD_HEIGHTS = [0.56, 0.96, 1.32];

/** How many layers of cartons a load `height` tall has, and how tall each is. */
const layersOf = (height: number) => {
  const layers = Math.max(1, Math.round(height / 0.32));
  return { layers, tall: height / layers };
};

/**
 * A load of cartons `height` tall on a pallet: layers of eight cartons, each a little off its
 * place, and a top layer with a carton or two taken already. Each carton shows its whole picture.
 */
export function loadShape(height: number): BufferGeometry {
  const random = seeded(Math.round(height * 100));
  const { layers, tall } = layersOf(height);
  const pieces: BufferGeometry[] = [];
  for (let layer = 0; layer < layers; layer++) {
    for (let across = 0; across < 2; across++) {
      for (let along = 0; along < 4; along++) {
        if (layer === layers - 1 && layers > 1 && random() < 0.2) continue;
        const sx = CARTON.length - CARTON.gap - random() * 0.008;
        const sy = CARTON.width - CARTON.gap - random() * 0.008;
        const sz = tall - 0.006;
        const x = -PALLET.width / 2 + (across + 0.5) * CARTON.length + (random() - 0.5) * 0.012;
        const y = -PALLET.depth / 2 + (along + 0.5) * CARTON.width + (random() - 0.5) * 0.012;
        pieces.push(placed(new BoxGeometry(sx, sy, sz), x, y, PALLET.height + layer * tall + sz / 2, (random() - 0.5) * 0.03));
      }
    }
  }
  return merge(pieces);
}

/** The stretch film around a load `height` tall: its four sides only, as film is wound on, a hair outside the cartons. */
export function filmShape(height: number): BufferGeometry {
  const { layers, tall } = layersOf(height);
  // Wound up to the full layers, under a top layer with gaps in it.
  const top = layers > 1 ? (layers - 1) * tall : height;
  const sides = [
    [PALLET.width + 0.01, 0, -PALLET.depth / 2 - 0.006, Math.PI],
    [PALLET.width + 0.01, 0, PALLET.depth / 2 + 0.006, 0],
    [PALLET.depth + 0.01, -PALLET.width / 2 - 0.006, 0, Math.PI / 2],
    [PALLET.depth + 0.01, PALLET.width / 2 + 0.006, 0, -Math.PI / 2],
  ] as const;
  return merge(
    sides.map(([wide, x, y, turn]) =>
      placed(
        new PlaneGeometry(wide, top + 0.04)
          .rotateX(Math.PI / 2)
          .rotateZ(Math.PI + turn),
        x,
        y,
        PALLET.height + top / 2,
      ),
    ),
  );
}
