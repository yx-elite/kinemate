import { stageFactory } from "@kinemate/design/tokens";
import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from "three";

// The factory's pictures, drawn from code on a canvas: nothing is downloaded. Most are greys that
// the material's colour tints, so one picture serves many colours. Each covers a known size in
// metres, which the shapes' texture coordinates follow (`metric` in shapes.ts).

/** The same numbers on every computer, so the factory looks the same everywhere. */
export function seeded(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let mixed = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

/** A picture `size` pixels square, drawn by `paint`, that repeats across a surface. */
function pattern(size: number, paint: (canvas: CanvasRenderingContext2D, size: number) => void, colour = true): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  paint(canvas.getContext("2d")!, size);
  const texture = new CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  if (colour) texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

const grey = (shade: number, alpha = 1) => `rgb(${shade} ${shade} ${shade} / ${alpha})`;

/** How many metres each picture covers, along both sides. */
export const TILE = { floor: 4, ribs: 1, slots: 0.1, mesh: 0.1, wood: 0.4, shutter: 1, stripes: 0.4, pegboard: 0.1, powder: 0.2, wear: 2, mill: 1, rope: 0.017, block: 0.3 };

/** Concrete, 4 m square: soft blotches, specks, a few hairline cracks, and the saw cuts at its edges. */
const concrete = () =>
  pattern(1024, (paint, size) => {
    const random = seeded(7);
    paint.fillStyle = grey(236);
    paint.fillRect(0, 0, size, size);
    for (let blotch = 0; blotch < 140; blotch++) {
      paint.fillStyle = grey(205 + Math.round(random() * 50), 0.16);
      paint.beginPath();
      paint.arc(random() * size, random() * size, 30 + random() * 140, 0, Math.PI * 2);
      paint.fill();
    }
    for (let speck = 0; speck < 9000; speck++) {
      paint.fillStyle = grey(150 + Math.round(random() * 105), 0.45);
      paint.fillRect(random() * size, random() * size, 1.5, 1.5);
    }
    paint.strokeStyle = grey(170, 0.35);
    paint.lineWidth = 1;
    for (let crack = 0; crack < 4; crack++) {
      let [x, y] = [random() * size, random() * size];
      paint.beginPath();
      paint.moveTo(x, y);
      for (let step = 0; step < 12; step++) paint.lineTo((x += (random() - 0.5) * 50), (y += (random() - 0.3) * 40));
      paint.stroke();
    }
    paint.fillStyle = grey(140, 0.75);
    paint.fillRect(0, 0, size, 3);
    paint.fillRect(0, 0, 3, size);
  });

/** Wall cladding, 1 m square: ribs every 25 cm, as on steel sheets. */
const ribs = () =>
  pattern(128, (paint, size) => {
    paint.fillStyle = grey(250);
    paint.fillRect(0, 0, size, size);
    for (let rib = 0; rib < 4; rib++) {
      const at = (rib * size) / 4;
      paint.fillStyle = grey(212);
      paint.fillRect(at, 0, 5, size);
      paint.fillStyle = grey(255);
      paint.fillRect(at + 5, 0, 3, size);
    }
  });

/** A rack upright's face, 10 cm high: two teardrop slots for the beams' hooks, every 5 cm. */
const slots = () =>
  pattern(128, (paint, size) => {
    paint.fillStyle = grey(255);
    paint.fillRect(0, 0, size, size);
    paint.fillStyle = grey(40);
    for (const y of [0.15, 0.65]) {
      for (const x of [0.25, 0.75]) {
        paint.beginPath();
        paint.roundRect(size * (x - 0.07), size * y, size * 0.14, size * 0.26, size * 0.06);
        paint.fill();
      }
    }
  });

/** A wire shelf deck, 10 cm square: thin wires both ways, see-through between them. */
const mesh = () =>
  pattern(
    128,
    (paint, size) => {
      paint.fillStyle = grey(255);
      paint.fillRect(0, 0, size, 10);
      for (const x of [0, size / 2]) paint.fillRect(x, 0, 6, size);
    },
    false,
  );

/**
 * One face of a carton, stretched over the whole face: fibre, darker folds at its edges, the brown
 * tape down its middle, and a shipping label with a bar code in a corner.
 */
const carton = () =>
  pattern(256, (paint, size) => {
    const random = seeded(11);
    paint.fillStyle = grey(236);
    paint.fillRect(0, 0, size, size);
    for (let fibre = 0; fibre < 2600; fibre++) {
      paint.fillStyle = grey(205 + Math.round(random() * 50), 0.3);
      paint.fillRect(random() * size, random() * size, 2 + random() * 3, 1);
    }
    // The folds: each edge a little darker, fading inward.
    for (let step = 0; step < 6; step++) {
      paint.strokeStyle = grey(150 + step * 14, 0.5 - step * 0.07);
      paint.lineWidth = 2;
      paint.strokeRect(step * 2 + 1, step * 2 + 1, size - step * 4 - 2, size - step * 4 - 2);
    }
    // Tape: a band of slightly shiny, lighter brown.
    paint.fillStyle = grey(250, 0.55);
    paint.fillRect(size * 0.43, 0, size * 0.14, size);
    paint.fillStyle = grey(200, 0.4);
    for (const x of [0.43, 0.57]) paint.fillRect(size * x - 1, 0, 2, size);
    // A label with a bar code and a few lines of text.
    const label = { x: size * 0.64, y: size * 0.6, w: size * 0.28, h: size * 0.22 };
    paint.fillStyle = grey(252);
    paint.fillRect(label.x, label.y, label.w, label.h);
    paint.fillStyle = grey(60);
    for (let line = 0; line < 3; line++) paint.fillRect(label.x + 6, label.y + 6 + line * 7, label.w * (0.4 + random() * 0.4), 3);
    for (let x = label.x + 6; x < label.x + label.w - 6; x += 2 + Math.round(random() * 2)) paint.fillRect(x, label.y + label.h - 18, random() < 0.5 ? 1 : 2, 12);
  });

/** Pallet wood, 40 cm square: wavy grain along the board, rings, a few knots and saw marks. */
const wood = () =>
  pattern(512, (paint, size) => {
    const random = seeded(5);
    paint.fillStyle = grey(232);
    paint.fillRect(0, 0, size, size);
    // Soft wide streaks along the board, lighter and darker, as sawn pine shows.
    for (let streak = 0; streak < 14; streak++) {
      paint.fillStyle = grey(random() < 0.5 ? 200 : 250, 0.18 + random() * 0.2);
      paint.fillRect(0, random() * size, size, 8 + random() * 40);
    }
    for (let line = 0; line < 140; line++) {
      const y = random() * size;
      const wave = 2 + random() * 6;
      const length = size / (1 + Math.floor(random() * 3));
      paint.strokeStyle = grey(165 + Math.round(random() * 70), 0.35 + random() * 0.3);
      paint.lineWidth = 0.6 + random() * 1.8;
      paint.beginPath();
      for (let x = 0; x <= size; x += 8) paint.lineTo(x, y + Math.sin((x / length) * Math.PI * 2) * wave);
      paint.stroke();
    }
    for (let knot = 0; knot < 5; knot++) {
      const [x, y] = [random() * size, random() * size];
      for (let ring = 4; ring > 0; ring--) {
        paint.fillStyle = grey(120 + ring * 22, 0.55);
        paint.beginPath();
        paint.ellipse(x, y, ring * 4, ring * 1.6, 0, 0, Math.PI * 2);
        paint.fill();
      }
    }
    // Rough saw marks across the grain.
    for (let mark = 0; mark < 30; mark++) {
      paint.fillStyle = grey(200, 0.18);
      paint.fillRect(random() * size, 0, 1 + random() * 2, size);
    }
  });

/** A roller door, 1 m square: slats 10 cm high, each with a light top and a shadowed foot. */
const shutter = () =>
  pattern(128, (paint, size) => {
    for (let slat = 0; slat < 10; slat++) {
      const y = (slat * size) / 10;
      paint.fillStyle = grey(245);
      paint.fillRect(0, y, size, size / 10);
      paint.fillStyle = grey(200);
      paint.fillRect(0, y + size / 10 - 3, size, 3);
    }
  });

/** Safety stripes, 40 cm square: yellow and black at 45°, as on guards and floor hatching. */
const stripes = () =>
  pattern(128, (paint, size) => {
    paint.fillStyle = stageFactory.safety;
    paint.fillRect(0, 0, size, size);
    paint.fillStyle = stageFactory.safetyBlack;
    for (let at = -size; at < size * 2; at += size / 2) {
      paint.beginPath();
      paint.moveTo(at, 0);
      paint.lineTo(at + size / 4, 0);
      paint.lineTo(at + size / 4 - size, size);
      paint.lineTo(at - size, size);
      paint.fill();
    }
  });

/** A warning sign: a black-edged yellow triangle with an exclamation mark, on white. */
function warningSign(paint: CanvasRenderingContext2D, size: number) {
  paint.fillStyle = grey(250);
  paint.fillRect(0, 0, size, size);
  const corners = [
    [size / 2, size * 0.12],
    [size * 0.9, size * 0.85],
    [size * 0.1, size * 0.85],
  ];
  paint.beginPath();
  for (const [x, y] of corners) paint.lineTo(x, y);
  paint.closePath();
  paint.fillStyle = stageFactory.safety;
  paint.fill();
  paint.lineWidth = size * 0.06;
  paint.strokeStyle = stageFactory.safetyBlack;
  paint.stroke();
  paint.fillStyle = stageFactory.safetyBlack;
  paint.fillRect(size * 0.47, size * 0.38, size * 0.06, size * 0.26);
  paint.fillRect(size * 0.47, size * 0.69, size * 0.06, size * 0.06);
}
const warning = () => pattern(128, warningSign);

/** A double arrow on a round handle, pointing across X: dark, with a light arrow. */
const arrows = () =>
  pattern(128, (paint, size) => {
    paint.fillStyle = stageFactory.handle;
    paint.beginPath();
    paint.arc(size / 2, size / 2, size / 2 - 2, 0, Math.PI * 2);
    paint.fill();
    paint.strokeStyle = stageFactory.handleArrow;
    paint.fillStyle = stageFactory.handleArrow;
    paint.lineWidth = size * 0.07;
    paint.beginPath();
    paint.moveTo(size * 0.3, size / 2);
    paint.lineTo(size * 0.7, size / 2);
    paint.stroke();
    for (const tip of [-1, 1]) {
      paint.beginPath();
      paint.moveTo(size / 2 + tip * size * 0.32, size / 2);
      paint.lineTo(size / 2 + tip * size * 0.18, size * 0.36);
      paint.lineTo(size / 2 + tip * size * 0.18, size * 0.64);
      paint.fill();
    }
  });

/** One face of an aluminium profile, stretched across the face: the T-slot down its middle, between two lips, and rounded edges. */
const profile = () =>
  pattern(64, (paint, size) => {
    const bands: [number, number, number][] = [
      [0, 1, 196],
      [0.07, 0.93, 236],
      [0.36, 0.64, 212],
      [0.42, 0.58, 128],
      [0.42, 0.45, 165],
    ];
    for (const [from, to, shade] of bands) {
      paint.fillStyle = grey(shade);
      paint.fillRect(size * from, 0, size * (to - from), size);
    }
  });

/** Pegboard, 10 cm square: square holes every 33 mm, cut out, so what is behind the board shows through them. */
const pegboard = () =>
  pattern(132, (paint, size) => {
    paint.fillStyle = grey(250);
    paint.fillRect(0, 0, size, size);
    const pitch = size / 3;
    const hole = Math.round(pitch * 0.4);
    for (let row = 0; row < 3; row++) {
      for (let column = 0; column < 3; column++) paint.clearRect(Math.round(column * pitch + (pitch - hole) / 2), Math.round(row * pitch + (pitch - hole) / 2), hole, hole);
    }
  });

/**
 * Powder coat, 20 cm square: the fine orange peel of sprayed paint, as soft specks a little lighter
 * and darker, that wrap round the edges. It bumps the paint and varies its sheen, so it is not in colour.
 */
const powder = () =>
  pattern(
    256,
    (paint, size) => {
      const random = seeded(19);
      paint.fillStyle = grey(200);
      paint.fillRect(0, 0, size, size);
      for (let speck = 0; speck < 2400; speck++) {
        const [x, y, radius] = [random() * size, random() * size, 1 + random() * 2.5];
        paint.fillStyle = grey(random() < 0.5 ? 170 : 235, 0.4);
        for (const dx of [-size, 0, size]) {
          for (const dy of [-size, 0, size]) {
            paint.beginPath();
            paint.arc(x + dx, y + dy, radius, 0, Math.PI * 2);
            paint.fill();
          }
        }
      }
    },
    false,
  );

/**
 * Small parts loose in a bin, stretched over the bin's floor: screws, nuts and washers in a heap,
 * light steel on the dark of the gaps between them.
 */
const parts = () =>
  pattern(128, (paint, size) => {
    const random = seeded(23);
    paint.fillStyle = grey(70);
    paint.fillRect(0, 0, size, size);
    for (let part = 0; part < 90; part++) {
      const [x, y, turn] = [random() * size, random() * size, random() * Math.PI];
      paint.save();
      paint.translate(x, y);
      paint.rotate(turn);
      paint.fillStyle = grey(150 + Math.round(random() * 100));
      paint.strokeStyle = grey(60);
      paint.lineWidth = 1;
      const kind = random();
      if (kind < 0.5) {
        // A screw: its shank and its round head.
        paint.fillRect(-9, -1.5, 16, 3);
        paint.beginPath();
        paint.arc(8, 0, 3.5, 0, Math.PI * 2);
        paint.fill();
        paint.stroke();
      } else {
        // A nut or a washer: a ring with its dark hole.
        paint.beginPath();
        for (let corner = 0; corner < 6; corner++) paint.lineTo(5 * Math.cos((corner * Math.PI) / 3), 5 * Math.sin((corner * Math.PI) / 3));
        paint.closePath();
        paint.fill();
        paint.stroke();
        paint.fillStyle = grey(45);
        paint.beginPath();
        paint.arc(0, 0, 2, 0, Math.PI * 2);
        paint.fill();
      }
      paint.restore();
    }
  });

/**
 * Worn crane paint, 2 m square: soft grime, dirt run down in faint streaks, and small chips where
 * the steel shows. It tints the paint, so it is grey.
 */
const wear = () =>
  pattern(512, (paint, size) => {
    const random = seeded(41);
    paint.fillStyle = grey(248);
    paint.fillRect(0, 0, size, size);
    for (let blotch = 0; blotch < 50; blotch++) {
      paint.fillStyle = grey(200 + Math.round(random() * 45), 0.14);
      paint.beginPath();
      paint.arc(random() * size, random() * size, 30 + random() * 90, 0, Math.PI * 2);
      paint.fill();
    }
    for (let streak = 0; streak < 90; streak++) {
      paint.fillStyle = grey(180 + Math.round(random() * 45), 0.16);
      paint.fillRect(random() * size, random() * size, 1 + random() * 3, 20 + random() * 140);
    }
    for (let chip = 0; chip < 26; chip++) {
      const [x, y, reach] = [random() * size, random() * size, 0.8 + random() * 2];
      paint.fillStyle = grey(150 + Math.round(random() * 40), 0.8);
      paint.beginPath();
      for (let corner = 0; corner < 6; corner++) paint.lineTo(x + Math.cos(corner) * reach * (0.5 + random()), y + Math.sin(corner) * reach * (0.5 + random()));
      paint.fill();
    }
  });

/** Mill scale on hot-rolled steel, 1 m square: dark and light patches, specks, and long streaks along the beam from the rolls. */
const mill = () =>
  pattern(256, (paint, size) => {
    const random = seeded(37);
    paint.fillStyle = grey(222);
    paint.fillRect(0, 0, size, size);
    for (let patch = 0; patch < 90; patch++) {
      paint.fillStyle = grey(160 + Math.round(random() * 95), 0.2);
      paint.beginPath();
      paint.ellipse(random() * size, random() * size, 4 + random() * 20, 10 + random() * 40, 0, 0, Math.PI * 2);
      paint.fill();
    }
    for (let streak = 0; streak < 50; streak++) {
      paint.fillStyle = grey(random() < 0.5 ? 175 : 250, 0.25);
      paint.fillRect(random() * size, random() * size, 1 + random() * 2, 40 + random() * 160);
    }
    for (let speck = 0; speck < 1500; speck++) {
      paint.fillStyle = grey(110 + Math.round(random() * 100), 0.35);
      paint.fillRect(random() * size, random() * size, 1, 1);
    }
  });

/**
 * Wire rope: one strand's rounded back between the dark grooves of its lay, at a slant, one strand
 * wide and 17 mm along. Wound on a drum, the same picture shows the turns of rope.
 */
const rope = () =>
  pattern(64, (paint, size) => {
    const image = paint.createImageData(size, size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const across = ((x + y) % size) / size;
        const shade = across < 0.12 ? 60 : 110 + 135 * Math.sin(((across - 0.12) / 0.88) * Math.PI);
        image.data.set([shade, shade, shade, 255], (y * size + x) * 4);
      }
    }
    paint.putImageData(image, 0, 0);
  });

/** Where each sign is in the crane's sheet of signs, as [left, bottom, right, top] shares of the picture. */
export const SIGNS = { capacity: [0, 0.5, 1, 1], warning: [0, 0, 0.5, 0.5], plate: [0.5, 0, 1, 0.5] } as const;

/**
 * The crane's signs on one sheet: across the top, its load, 5 t, in black on white; below, a warning
 * sticker with lines of small print, and the hoist's grey data plate.
 */
const signs = () =>
  pattern(512, (paint, size) => {
    const half = size / 2;
    paint.fillStyle = grey(250);
    paint.fillRect(0, 0, size, size);
    paint.lineWidth = 10;
    paint.strokeStyle = stageFactory.safetyBlack;
    paint.strokeRect(10, 10, size - 20, half - 20);
    paint.fillStyle = stageFactory.safetyBlack;
    paint.font = `bold ${half * 0.62}px sans-serif`;
    paint.textAlign = "center";
    paint.textBaseline = "middle";
    paint.fillText("5 t", half, half / 2 + 6);
    paint.save();
    paint.translate(half * 0.15, half);
    warningSign(paint, half * 0.7);
    paint.restore();
    paint.fillStyle = grey(70);
    for (let line = 0; line < 4; line++) paint.fillRect(half * 0.12, half * (1.72 + line * 0.06), half * (line === 3 ? 0.5 : 0.76), half * 0.03);
    paint.fillStyle = grey(196);
    paint.fillRect(half + 8, half + 8, half - 16, half - 16);
    paint.fillStyle = grey(90);
    for (let line = 0; line < 7; line++) paint.fillRect(half + 28, half * (1.12 + line * 0.11), half * (line % 3 === 0 ? 0.4 : 0.7), half * 0.04);
  });

/** Where the pendant's front is in its picture, as [left, bottom, right, top] shares, and a plain part for its sides. */
export const PENDANT_FACES = { front: [0, 0, 0.25, 1], plain: [0.6, 0.1, 0.9, 0.9] } as const;

/**
 * The pendant control: yellow plastic, with on its front a red stop button in a black collar at the
 * top, and below it six black buttons, each with a white arrow for the way it moves the crane.
 */
const pendant = () =>
  pattern(256, (paint, size) => {
    const width = size / 4;
    const middle = width / 2;
    paint.fillStyle = stageFactory.pendant;
    paint.fillRect(0, 0, size, size);
    paint.strokeStyle = grey(0, 0.18);
    paint.lineWidth = 3;
    paint.strokeRect(2, 2, width - 4, size - 4);
    const button = (y: number, radius: number, colour: string) => {
      paint.fillStyle = colour;
      paint.beginPath();
      paint.arc(middle, y, radius, 0, Math.PI * 2);
      paint.fill();
    };
    button(30, 26, stageFactory.safetyBlack);
    button(30, 20, stageFactory.extinguisher);
    for (let at = 0; at < 6; at++) {
      const y = 76 + at * 30;
      button(y, 12, stageFactory.safetyBlack);
      // The arrows point up, down, left, right, ahead and back, in pairs.
      const turn = [0, Math.PI, -Math.PI / 2, Math.PI / 2, 0, Math.PI][at];
      paint.save();
      paint.translate(middle, y);
      paint.rotate(turn);
      paint.fillStyle = stageFactory.white;
      paint.beginPath();
      paint.moveTo(0, -6);
      paint.lineTo(5, 4);
      paint.lineTo(-5, 4);
      paint.fill();
      paint.restore();
    }
  });

/**
 * A soft patch of shade, as on the floor under a bench or a rack: darkest in its middle, fading out
 * to nothing at its edges. White, so the material's colour shows; its alpha carries the shade.
 */
const shade = () =>
  pattern(128, (paint, size) => {
    const picture = paint.createImageData(size, size);
    const [core, fade] = [0.18, 0.32];
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const [dx, dy] = [x, y].map((at) => Math.max(0, Math.abs((at + 0.5) / size - 0.5) - core));
        const out = Math.min(1, Math.hypot(dx, dy) / fade);
        const at = (y * size + x) * 4;
        picture.data.fill(255, at, at + 3);
        picture.data[at + 3] = Math.round(255 * (1 - out * out * (3 - 2 * out)));
      }
    }
    paint.putImageData(picture, 0, 0);
  });

const MAKERS = { concrete, ribs, slots, mesh, carton, wood, shutter, stripes, warning, arrows, profile, pegboard, powder, parts, wear, mill, rope, signs, pendant, shade };

/** Every picture of the factory, made the first time it is asked for, once a stage. */
export type Patterns = { [name in keyof typeof MAKERS]: CanvasTexture } & { dispose(): void };

export function createPatterns(): Patterns {
  const made = new Map<string, CanvasTexture>();
  const patterns = { dispose: () => made.forEach((texture) => texture.dispose()) } as Patterns;
  for (const [name, make] of Object.entries(MAKERS)) {
    Object.defineProperty(patterns, name, {
      get() {
        let texture = made.get(name);
        if (!texture) made.set(name, (texture = make()));
        return texture;
      },
    });
  }
  return patterns;
}
