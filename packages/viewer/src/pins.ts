import { stagePin } from "@kinemate/design/tokens";
import { Box3, type Camera, type InstancedMesh, Matrix4, type Object3D, Vector3 } from "three";
import type { PartIndex, Piece } from "./part-index.ts";

/** A numbered pin: its number, the paths of the parts it stands on, and whether it is lit. */
export type Pin = { n: number; paths: readonly string[]; lit?: boolean };

/** A pin's round head and the stem under it, in pixels on screen. */
const HEAD = 20;
const STEM = 9;

/**
 * A pin's picture: a round head with its number, on a short stem that ends at the point it marks.
 * It is drawn by the page, over the 3D picture, so its number is as sharp as any other words:
 * the 3D picture may be drawn with fewer pixels than the screen has.
 */
function pinPicture(n: number): { whole: HTMLElement; head: HTMLElement; stem: HTMLElement } {
  const whole = document.createElement("div");
  Object.assign(whole.style, { position: "absolute", left: "0", top: "0", width: `${HEAD}px`, height: `${HEAD + STEM}px`, willChange: "transform" });
  const stem = document.createElement("div");
  Object.assign(stem.style, { position: "absolute", left: `${HEAD / 2 - 1}px`, top: `${HEAD - 2}px`, width: "2px", height: `${STEM + 2}px` });
  const head = document.createElement("div");
  Object.assign(head.style, { position: "absolute", left: "0", top: "0", width: `${HEAD}px`, height: `${HEAD}px`, borderRadius: "50%", display: "grid", placeItems: "center", fontWeight: "600", fontSize: `${n > 9 ? 10 : 11}px`, lineHeight: "1", fontVariantNumeric: "tabular-nums", letterSpacing: "0" });
  head.textContent = String(n);
  // The page finds a pin by its number, such as to drop the number into the chat from it.
  whole.dataset.pin = String(n);
  head.dataset.pinHead = "";
  whole.append(stem, head);
  return { whole, head, stem };
}

/**
 * Numbered pins on parts of the model, for the parts a chat points at: each stands on top of its
 * parts' box, where they are now, and keeps its size on screen however far the camera is. Laid over
 * the 3D picture, so no part hides a pin. A pin whose parts are all hidden hides too. Clicks never meet
 * a pin: it is not part of the model.
 */
export function createPins() {
  const layer = document.createElement("div");
  layer.setAttribute("aria-hidden", "true");
  Object.assign(layer.style, { position: "absolute", inset: "0", overflow: "hidden", pointerEvents: "none" });
  let dark = false;
  /** Each pin, its picture, the point it marks and whether any of its parts shows. */
  let shown: { pin: Pin; picture: ReturnType<typeof pinPicture>; at: Vector3; seen: boolean }[] = [];
  const paint = ({ pin, picture }: (typeof shown)[number]) => {
    const colours = stagePin[pin.lit ? "lit" : dark ? "dark" : "light"];
    picture.head.style.background = picture.stem.style.background = colours.disc;
    picture.head.style.color = colours.number;
  };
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
    /** Whether any pin is set. */
    get shown() {
      return shown.length > 0;
    },
    /** Sets the pins, and nothing else. Call `place` after it, then `draw`. */
    show(pins: readonly Pin[]) {
      shown = pins.map((pin) => {
        const one = { pin, picture: pinPicture(pin.n), at: new Vector3(), seen: false };
        one.picture.whole.style.visibility = "hidden";
        // The pin of the number under the pointer stands over the others.
        if (pin.lit) one.picture.whole.style.zIndex = "1";
        paint(one);
        return one;
      });
      layer.replaceChildren(...shown.map((one) => one.picture.whole));
    },
    /** A light or a dark stage: the pins turn to the colour that shows on it. */
    setDark(next: boolean) {
      if (dark === next) return;
      dark = next;
      shown.forEach(paint);
    },
    /**
     * Stands each pin on top of its parts' box as the parts stand now, `up` being the stage's up.
     * The model must stand where it will be drawn. `hides` says which pieces are out of sight.
     */
    place(model: Object3D, parts: PartIndex, hides: (piece: Piece) => boolean, up: Vector3) {
      model.updateWorldMatrix(true, true);
      for (const one of shown) {
        box.makeEmpty();
        for (const path of one.pin.paths) {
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
     * Moves each pin to where `camera` sees its point, on a picture `width` by `height` pixels. Call it
     * after every picture drawn. A pin stands on whole pixels, so its number never blurs, and keeps
     * its size however far the camera is. A pin behind the camera hides.
     */
    draw(camera: Camera, width: number, height: number) {
      for (const { picture, at, seen } of shown) {
        spot.copy(at).project(camera);
        const inSight = seen && spot.z > -1 && spot.z < 1;
        picture.whole.style.visibility = inSight ? "visible" : "hidden";
        // The stem's foot is the point the pin marks.
        if (inSight) picture.whole.style.transform = `translate(${Math.round(((spot.x + 1) / 2) * width - HEAD / 2)}px, ${Math.round(((1 - spot.y) / 2) * height - HEAD - STEM)}px)`;
      }
    },
    dispose() {
      shown = [];
      layer.remove();
    },
  };
}
