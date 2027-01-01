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
 * from its top left, and how it colours itself on a light or a dark stage. `body` is what steps out
 * of the way of other markers, and `reach` the line that then still leads from it to the point.
 */
type Picture = {
  whole: HTMLElement;
  body: HTMLElement;
  reach: HTMLElement;
  foot: readonly [x: number, y: number];
  paint: (dark: boolean) => void;
  /** The box no other marker may cover, in pixels: its width and height, centred over its foot, and how far over the foot it ends. */
  size: () => readonly [width: number, height: number, over: number];
  /** Its place over or under the other markers of its layer while it stands on its point. */
  layer?: string;
};

/** A new element with these styles. */
function element(style: Partial<CSSStyleDeclaration>): HTMLElement {
  const made = document.createElement("div");
  Object.assign(made.style, style);
  return made;
}

/** The line from a marker's foot to its point: one pixel high, and stretched to as far as the marker steps. */
const reachFrom = ([x, y]: Picture["foot"]) => element({ position: "absolute", left: `${x - 1}px`, top: `${y - 1}px`, width: "2px", height: "1px", transformOrigin: "bottom", transform: "scaleY(0)" });

/**
 * A pin's picture: a round head with its number, on a short stem that ends at the point it marks.
 * The page finds a pin by its number, such as to drop the number into the chat from it.
 */
function pinPicture(pin: Pin): Picture {
  const foot = [HEAD / 2, PIN_HEIGHT] as const;
  const whole = element({ position: "absolute", left: "0", top: "0", width: `${HEAD}px`, height: `${PIN_HEIGHT}px`, willChange: "transform" });
  const reach = reachFrom(foot);
  const body = element({ position: "absolute", inset: "0" });
  const stem = element({ position: "absolute", left: `${HEAD / 2 - 1}px`, top: `${HEAD - 2}px`, width: "2px", height: `${STEM + 2}px` });
  const head = element({ position: "absolute", left: "0", top: "0", width: `${HEAD}px`, height: `${HEAD}px`, borderRadius: "50%", display: "grid", placeItems: "center", fontWeight: "600", fontSize: `${pin.n > 9 ? 10 : 11}px`, lineHeight: "1", fontVariantNumeric: "tabular-nums", letterSpacing: "0" });
  head.textContent = String(pin.n);
  whole.dataset.pin = String(pin.n);
  head.dataset.pinHead = "";
  body.append(stem, head);
  whole.append(reach, body);
  return {
    whole,
    body,
    reach,
    foot,
    paint(dark) {
      const colours = stagePin[pin.lit ? "lit" : dark ? "dark" : "light"];
      head.style.background = stem.style.background = reach.style.background = colours.disc;
      head.style.color = colours.number;
    },
    size: () => [HEAD, HEAD, STEM],
    // The pin of the number under the pointer stands over the others.
    layer: pin.lit ? "1" : "",
  };
}

/** How far a label's tag stands above the point it marks, with the tip under it, in pixels. */
const TIP = 5;

/** A label's picture: a small tag with its words, its tip on the point it marks, in the pins' colours. */
function labelPicture(label: Label): Picture {
  const foot = [0, 0] as const;
  const whole = element({ position: "absolute", left: "0", top: "0", width: "0", height: "0", willChange: "transform" });
  const reach = reachFrom(foot);
  const body = element({ position: "absolute", inset: "0" });
  const tag = element({ position: "absolute", left: "0", bottom: `${TIP}px`, transform: "translateX(-50%)", padding: "3px 7px", borderRadius: "6px", fontWeight: "500", fontSize: "12px", lineHeight: "1.25", whiteSpace: "nowrap" });
  const tip = element({ position: "absolute", left: "50%", bottom: "-3px", width: "7px", height: "7px", transform: "translateX(-50%) rotate(45deg)" });
  tag.textContent = label.text;
  whole.dataset.label = label.text;
  tag.append(tip);
  body.append(tag);
  whole.append(reach, body);
  /** Measured once it shows: its words never change. */
  let measured: readonly [number, number, number] | undefined;
  return {
    whole,
    body,
    reach,
    foot,
    paint(dark) {
      const colours = stagePin[dark ? "dark" : "light"];
      tag.style.background = tip.style.background = reach.style.background = colours.disc;
      tag.style.color = colours.number;
    },
    size() {
      if (measured) return measured;
      measured = [tag.offsetWidth ?? 0, (tag.offsetHeight ?? 0) + TIP, 0];
      // Its words stand on whole pixels.
      tag.style.transform = `translateX(${-Math.round(measured[0] / 2)}px)`;
      return measured;
    },
  };
}

/** The least room between two markers, in pixels. */
const APART = 3;
/** A marker that stepped away comes back only once it has this much room, so it never flickers at the edge of another. */
const BACK = 8;
/** How a marker steps: a short glide beside the 3D view, which draws nothing more for it. */
const STEP = "transform 180ms var(--ease-fluid, ease-out)";

/** The box a marker takes on the picture, in pixels. */
export type Taken = { left: number; right: number; top: number; bottom: number };

/**
 * Markers laid over the 3D picture, each on top of its parts' box where they are now, or on its
 * point: they keep their size on screen however far the camera is, and no part hides them. A marker
 * whose parts are all hidden hides too. Clicks never meet one: it is not part of the model.
 */
function createMarkers<T extends { paths: readonly string[]; at?: readonly [number, number, number] }>(picture: (item: T) => Picture) {
  const layer = document.createElement("div");
  layer.setAttribute("aria-hidden", "true");
  Object.assign(layer.style, { position: "absolute", inset: "0", overflow: "hidden", pointerEvents: "none" });
  // Markers of one layer that step behind each other never go behind another layer.
  layer.style.isolation = "isolate";
  const still = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  let dark = false;
  /** Each marker, its picture, the point it marks, whether any of its parts shows, how far it stepped up, and whether the last picture had it. */
  let shown: { item: T; picture: Picture; at: Vector3; seen: boolean; up: number; drawn: boolean }[] = [];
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
        const one = { item, picture: picture(item), at: new Vector3(), seen: false, up: 0, drawn: false };
        one.picture.whole.style.visibility = "hidden";
        one.picture.whole.style.zIndex = one.picture.layer ?? "";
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
     * One that would cover another steps clear of it, straight up or down, and a line leads back to its
     * point. `taken` has the boxes to keep clear of, and gets the ones of these markers too: hand it on to
     * other markers in the same view. `left` is where this picture starts in that view.
     */
    draw(camera: Camera, width: number, height: number, { shows, taken = [], left = 0 }: { shows?: (item: T, x: number, y: number) => boolean; taken?: Taken[]; left?: number } = {}) {
      shown.forEach((one, order) => {
        const { item, picture, at, seen } = one;
        const { whole, body, reach, foot } = picture;
        spot.copy(at).project(camera);
        const x = Math.round(((spot.x + 1) / 2) * width);
        const y = Math.round(((1 - spot.y) / 2) * height);
        const inSight = seen && spot.z > -1 && spot.z < 1 && (shows?.(item, x, y) ?? true);
        const glides = one.drawn && !still;
        one.drawn = inSight;
        whole.style.visibility = inSight ? "visible" : "hidden";
        if (!inSight) return;
        whole.style.transform = `translate(${x - foot[0]}px, ${y - foot[1]}px)`;
        const [wide, high, over] = picture.size();
        const box = { left: left + x - wide / 2, right: left + x + wide / 2, top: y - over - high, bottom: y - over };
        const up = stepUp(taken, box, one.up);
        taken.push({ ...box, top: box.top - up, bottom: box.bottom - up });
        if (up === one.up) return;
        one.up = up;
        // One that just came into sight stands in its place at once.
        body.style.transition = reach.style.transition = glides ? STEP : "none";
        body.style.transform = `translateY(${-up}px)`;
        reach.style.transform = `scaleY(${up})`;
        // Its line passes behind the markers it stepped over.
        whole.style.zIndex = up ? String(-1 - order) : (picture.layer ?? "");
      });
    },
    dispose() {
      shown = [];
      layer.remove();
    },
  };
}

/**
 * How far up a marker steps, in pixels, so that its box is clear of every box `taken`: 0 where it is clear already,
 * else to just over the nearest one with room, or down (less than 0) to just under one when up would leave the
 * picture. `was` is how far it stepped in the last picture.
 */
export function stepUp(taken: readonly Taken[], { left, right, top, bottom }: Taken, was = 0): number {
  const beside = was === 0 ? APART : BACK;
  const near = taken.filter((other) => left < other.right + beside && right > other.left - beside);
  const clear = (up: number, under = APART) => near.every((other) => bottom - up <= other.top - APART || top - up >= other.bottom + under);
  if (clear(0, was > 0 ? BACK : APART)) return 0;
  const ups = near.map((other) => bottom - other.top + APART).filter((up) => up > 0 && clear(up));
  const downs = near.map((other) => top - other.bottom - APART).filter((up) => up < 0 && clear(up));
  const up = Math.min(...ups);
  // One that went down for want of room goes up again only once there is some to spare.
  if (top - up >= (was < 0 ? BACK : 0)) return up;
  return downs.length > 0 ? Math.max(...downs) : 0;
}

/** Numbered pins on parts of the model, for the parts a chat points at: each stands on top of its parts. */
export const createPins = () => createMarkers(pinPicture);

/** Name tags on the model, such as of its belts, moving groups and stations, each on top of its parts or on its point. */
export const createLabels = () => createMarkers(labelPicture);
