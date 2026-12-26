import { stagePin } from "@kinemate/design/tokens";
import { Box3, type Camera, type InstancedMesh, Matrix4, type Object3D, Vector3 } from "three";
import type { PartIndex, Piece } from "./part-index.ts";

/** A numbered pin: its number, the paths of the parts it stands on, and whether it is lit. */
export type Pin = { n: number; paths: readonly string[]; lit?: boolean };

/**
 * A name tag in 3D, such as a belt's or a station's: its words, and what it stands on: the parts at
 * `paths`, or the point `at`, in mm in the drawing's own frame.
 */
export type Label = { text: string; paths: readonly string[]; at?: readonly [number, number, number] };

/** A pin's round head and the stem under it, in pixels on screen. */
const HEAD = 20;
const STEM = 9;
/** How high a pin stands over the point it marks. */
export const PIN_HEIGHT = HEAD + STEM;

/**
 * One marker's picture: the element laid over the 3D picture, where its foot is in it, in pixels
 * from its top left, and how it colours itself on a light or a dark stage.
 */
type Picture = {
  whole: HTMLElement;
  foot: readonly [x: number, y: number];
  paint: (dark: boolean) => void;
  /** For a picture that steps up out of the way of the ones before it: its width and height in pixels, centred over its foot. */
  size?: () => readonly [width: number, height: number];
};

/** A new element with these styles. */
function element(style: Partial<CSSStyleDeclaration>): HTMLElement {
  const made = document.createElement("div");
  Object.assign(made.style, style);
  return made;
}

/**
 * A pin's picture: a round head with its number, on a short stem that ends at the point it marks.
 * The page finds a pin by its number, such as to drop the number into the chat from it.
 */
function pinPicture(pin: Pin): Picture {
  const whole = element({ position: "absolute", left: "0", top: "0", width: `${HEAD}px`, height: `${PIN_HEIGHT}px`, willChange: "transform" });
  const stem = element({ position: "absolute", left: `${HEAD / 2 - 1}px`, top: `${HEAD - 2}px`, width: "2px", height: `${STEM + 2}px` });
  const head = element({ position: "absolute", left: "0", top: "0", width: `${HEAD}px`, height: `${HEAD}px`, borderRadius: "50%", display: "grid", placeItems: "center", fontWeight: "600", fontSize: `${pin.n > 9 ? 10 : 11}px`, lineHeight: "1", fontVariantNumeric: "tabular-nums", letterSpacing: "0" });
  head.textContent = String(pin.n);
  whole.dataset.pin = String(pin.n);
  head.dataset.pinHead = "";
  // The pin of the number under the pointer stands over the others.
  if (pin.lit) whole.style.zIndex = "1";
  whole.append(stem, head);
  return {
    whole,
    foot: [HEAD / 2, PIN_HEIGHT],
    paint(dark) {
      const colours = stagePin[pin.lit ? "lit" : dark ? "dark" : "light"];
      head.style.background = stem.style.background = colours.disc;
      head.style.color = colours.number;
    },
  };
}

/** How far a label's tag stands above the point it marks, with the tip under it, in pixels. */
const TIP = 5;

/** A label's picture: a small tag with its words, its tip on the point it marks, in the pins' colours. */
function labelPicture(label: Label): Picture {
  const whole = element({ position: "absolute", left: "0", top: "0", width: "0", height: "0", willChange: "transform" });
  const tag = element({ position: "absolute", left: "0", bottom: `${TIP}px`, transform: "translateX(-50%)", padding: "3px 7px", borderRadius: "6px", fontWeight: "500", fontSize: "12px", lineHeight: "1.25", whiteSpace: "nowrap" });
  const tip = element({ position: "absolute", left: "50%", bottom: "-3px", width: "7px", height: "7px", transform: "translateX(-50%) rotate(45deg)" });
  tag.textContent = label.text;
  whole.dataset.label = label.text;
  tag.append(tip);
  whole.append(tag);
  /** Measured once it shows: its words never change. */
  let measured: readonly [number, number] | undefined;
  return {
    whole,
    foot: [0, 0],
    paint(dark) {
      const colours = stagePin[dark ? "dark" : "light"];
      tag.style.background = tip.style.background = colours.disc;
      tag.style.color = colours.number;
    },
    size: () => (measured ??= [tag.offsetWidth ?? 0, (tag.offsetHeight ?? 0) + TIP]),
  };
}

/** The room between two labels that step apart, in pixels. */
const APART = 3;

/**
 * Markers laid over the 3D picture, each on top of its parts' box where they are now, or on its
 * point: they keep their size on screen however far the camera is, and no part hides them. A marker
 * whose parts are all hidden hides too. Clicks never meet one: it is not part of the model.
 */
function createMarkers<T extends { paths: readonly string[]; at?: readonly [number, number, number] }>(picture: (item: T) => Picture) {
  const layer = document.createElement("div");
  layer.setAttribute("aria-hidden", "true");
  Object.assign(layer.style, { position: "absolute", inset: "0", overflow: "hidden", pointerEvents: "none" });
  let dark = false;
  /** Each marker, its picture, the point it marks and whether any of its parts shows. */
  let shown: { item: T; picture: Picture; at: Vector3; seen: boolean }[] = [];
  const spot = new Vector3();
  const box = new Box3();
  const own = new Box3();
  const placed = new Matrix4();
  const copyAt = new Matrix4();
  const middle = new Vector3();
  const size = new Vector3();
  return {
    /** Lay this over the 3D picture, in the same box. */
    layer,
    /** Whether any marker is set. */
    get shown() {
      return shown.length > 0;
    },
    /** Sets the markers, and nothing else. Call `place` after it, then `draw`. */
    show(items: readonly T[]) {
      shown = items.map((item) => {
        const one = { item, picture: picture(item), at: new Vector3(), seen: false };
        one.picture.whole.style.visibility = "hidden";
        one.picture.paint(dark);
        return one;
      });
      layer.replaceChildren(...shown.map((one) => one.picture.whole));
    },
    /** A light or a dark stage: the markers turn to the colour that shows on it. */
    setDark(next: boolean) {
      if (dark === next) return;
      dark = next;
      for (const one of shown) one.picture.paint(dark);
    },
    /**
     * Stands each marker on top of its parts' box as the parts stand now, `up` being the stage's up,
     * or on its point. The model must stand where it will be drawn. `hides` says which pieces are out
     * of sight.
     */
    place(model: Object3D, parts: PartIndex, hides: (piece: Piece) => boolean, up: Vector3) {
      model.updateWorldMatrix(true, true);
      for (const one of shown) {
        if (one.item.at) {
          one.at.set(...one.item.at).divideScalar(1000).applyMatrix4(model.matrixWorld);
          one.seen = true;
          continue;
        }
        box.makeEmpty();
        for (const path of one.item.paths) {
          for (const piece of parts.piecesOf(path)) {
            if (hides(piece)) continue;
            const { mesh, copy } = piece;
            mesh.geometry.boundingBox ?? mesh.geometry.computeBoundingBox();
            placed.copy(mesh.matrixWorld);
            if (copy !== undefined) placed.multiply((mesh as InstancedMesh).getMatrixAt(copy, copyAt));
            box.union(own.copy(mesh.geometry.boundingBox!).applyMatrix4(placed));
          }
        }
        one.seen = !box.isEmpty();
        if (!one.seen) continue;
        box.getCenter(middle);
        box.getSize(size);
        one.at.copy(middle).addScaledVector(up, (Math.abs(size.x * up.x) + Math.abs(size.y * up.y) + Math.abs(size.z * up.z)) / 2);
      }
    },
    /**
     * Moves each marker to where `camera` sees its point, on a picture `width` by `height` pixels.
     * Call it after every picture drawn. A marker stands on whole pixels, so its words never blur,
     * and keeps its size however far the camera is. One behind the camera hides, and so
     * does one `shows` says no to, by how far from the left and the top of the picture its point is.
     */
    draw(camera: Camera, width: number, height: number, shows?: (item: T, x: number, y: number) => boolean) {
      /** The boxes of the pictures that step apart, placed so far: left, right, top, bottom. */
      const taken: [number, number, number, number][] = [];
      for (const { item, picture, at, seen } of shown) {
        spot.copy(at).project(camera);
        const x = Math.round(((spot.x + 1) / 2) * width);
        let y = Math.round(((1 - spot.y) / 2) * height);
        const inSight = seen && spot.z > -1 && spot.z < 1 && (shows?.(item, x, y) ?? true);
        picture.whole.style.visibility = inSight ? "visible" : "hidden";
        if (!inSight) continue;
        const [wide, high] = picture.size?.() ?? [0, 0];
        if (wide > 0) {
          // A label that would cover one before it steps up over it, until it is clear, or down
          // under it when up would leave the picture.
          const above = clear(taken, x, y, wide, high, true);
          y = above - high >= 0 ? above : clear(taken, x, y, wide, high, false);
          taken.push([x - wide / 2, x + wide / 2, y - high, y]);
        }
        picture.whole.style.transform = `translate(${x - picture.foot[0]}px, ${y - picture.foot[1]}px)`;
      }
    },
    dispose() {
      shown = [];
      layer.remove();
    },
  };
}

/**
 * Where the foot of a picture `wide` by `high`, centred on `x` with its foot at `y`, stands clear of
 * every box `taken` (left, right, top, bottom): stepping up over each one it would cover, or down
 * under it.
 */
function clear(taken: readonly [number, number, number, number][], x: number, y: number, wide: number, high: number, up: boolean): number {
  for (let moved = true; moved; ) {
    moved = false;
    for (const [left, right, top, bottom] of taken) {
      if (x + wide / 2 > left && x - wide / 2 < right && y > top && y - high < bottom) {
        y = up ? top - APART : bottom + high + APART;
        moved = true;
      }
    }
  }
  return y;
}

/** Numbered pins on parts of the model, for the parts a chat points at: each stands on top of its parts. */
export const createPins = () => createMarkers(pinPicture);

/** Name tags on the model, such as of its belts, moving groups and stations, each on top of its parts or on its point. */
export const createLabels = () => createMarkers(labelPicture);
