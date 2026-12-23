import type { FactorySide } from "@kinemate/schema";
import { BoxGeometry, type BufferGeometry, Color, Float32BufferAttribute, InstancedMesh, type Material, Matrix4, Mesh, PlaneGeometry, Quaternion, Vector3 } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// The factory's shapes, in metres, Z up. Each kind of piece, such as a pallet or a beam, is one
// drawing of many copies (`Drawings`), whatever side of the hall the copies stand on. Big one-off
// pieces, such as the walls, are merged into one shape per material (`Props`). So the whole hall
// stays a few dozen draws.

export const unit = new BoxGeometry(1, 1, 1);
/** A square that faces down, for what hangs under the roof: from above, outside, it never shows. */
export const facingDown = new PlaneGeometry(1, 1).rotateX(Math.PI);
const ALONG_X = new Vector3(1, 0, 0);

/** Places of copies of one drawing, as it is built. */
export type Copies = Matrix4[];

/** The place of a box with its centre at x, y, z, its sides `sx`, `sy`, `sz` long, turned `turn` around Z. */
export const boxAt = (x: number, y: number, z: number, sx: number, sy: number, sz: number, turn = 0) =>
  new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), turn), new Vector3(sx, sy, sz));

/** A bar `thick` square from `from` to `to`. */
export function bar(copies: Copies, from: Vector3, to: Vector3, thick: number) {
  const along = to.clone().sub(from);
  copies.push(new Matrix4().compose(from.clone().addScaledVector(along, 0.5), new Quaternion().setFromUnitVectors(ALONG_X, along.clone().normalize()), new Vector3(along.length(), thick, thick)));
}

/** What steps aside together: what stands on one side of the hall, or what hangs under its roof. */
export type HallPart = FactorySide | "roof";

/** The copies of one drawing: where each stands, the part of the hall it belongs to, and its colour. */
type Kind = { places: Matrix4[]; parts: (HallPart | undefined)[]; colours: (Color | undefined)[] };
const HIDDEN = new Matrix4().makeScale(0, 0, 0);
const WHITE = new Color(1, 1, 1);

/**
 * Every copy of every drawing in the hall, gathered as it is built. A copy that belongs to a part of
 * the hall, such as a pallet in the rack row on the left, steps aside with that part (`hide`).
 */
export class Drawings {
  private readonly kinds = new Map<Material, Map<BufferGeometry, Kind>>();
  private readonly made: { mesh: InstancedMesh; kind: Kind }[] = [];

  /** Adds a copy of `shape` in `material` at `place`, in `part` of the hall when given, in `colour` when given. */
  put(material: Material, shape: BufferGeometry, place: Matrix4, part?: HallPart, colour?: Color) {
    let shapes = this.kinds.get(material);
    if (!shapes) this.kinds.set(material, (shapes = new Map()));
    let kind = shapes.get(shape);
    if (!kind) shapes.set(shape, (kind = { places: [], parts: [], colours: [] }));
    kind.places.push(place);
    kind.parts.push(part);
    kind.colours.push(colour);
  }

  /** Adds a box in `material` with its centre at x, y, z and its sides `sx`, `sy`, `sz` long. */
  box(material: Material, x: number, y: number, z: number, sx: number, sy: number, sz: number, part?: HallPart) {
    this.put(material, unit, boxAt(x, y, z, sx, sy, sz), part);
  }

  /** One drawing for each kind of piece. */
  meshes(): InstancedMesh[] {
    for (const [material, shapes] of this.kinds) {
      for (const [shape, kind] of shapes) {
        const mesh = new InstancedMesh(shape, material, kind.places.length);
        kind.places.forEach((place, at) => mesh.setMatrixAt(at, place));
        if (kind.colours.some(Boolean)) kind.colours.forEach((colour, at) => mesh.setColorAt(at, colour ?? WHITE));
        mesh.computeBoundingSphere();
        this.made.push({ mesh, kind });
      }
    }
    return this.made.map(({ mesh }) => mesh);
  }

  /** Hides every copy that belongs to a part in `hidden`, and shows the others again. */
  hide(hidden: ReadonlySet<HallPart>) {
    for (const { mesh, kind } of this.made) {
      if (!kind.parts.some(Boolean)) continue;
      kind.parts.forEach((part, at) => mesh.setMatrixAt(at, part && hidden.has(part) ? HIDDEN : kind.places[at]));
      mesh.instanceMatrix.needsUpdate = true;
    }
  }
}

/**
 * A box `sx` by `sy` by `sz` metres whose pictures keep their size in metres: a picture that covers
 * `tile` metres repeats along each face instead of stretching over it.
 */
export function metric(sx: number, sy: number, sz: number, tile: number) {
  const box = new BoxGeometry(sx, sy, sz);
  const uv = box.getAttribute("uv");
  // Each face's width and height, in the order three.js builds them: +X, -X, +Y, -Y, +Z, -Z.
  const faces = [
    [sz, sy],
    [sz, sy],
    [sx, sz],
    [sx, sz],
    [sx, sy],
    [sx, sy],
  ];
  faces.forEach(([across, up], face) => {
    for (let corner = 0; corner < 4; corner++) {
      const at = face * 4 + corner;
      uv.setXY(at, (uv.getX(at) * across) / tile, (uv.getY(at) * up) / tile);
    }
  });
  return box;
}

/** A flat square, `width` by `height` metres, facing +Z, whose picture covers `tile` metres and repeats. */
export function metricPlane(width: number, height: number, tile: number) {
  const plane = new PlaneGeometry(width, height);
  const uv = plane.getAttribute("uv");
  for (let at = 0; at < uv.count; at++) uv.setXY(at, (uv.getX(at) * width) / tile, (uv.getY(at) * height) / tile);
  return plane;
}

/** Scales a shape's picture, whose coordinates are in metres, to `tile` metres a repeat. */
export function tiled(shape: BufferGeometry, tile: number) {
  const uv = shape.getAttribute("uv");
  for (let at = 0; at < uv.count; at++) uv.setXY(at, uv.getX(at) / tile, uv.getY(at) / tile);
  return shape;
}

/** Paints a whole shape in `colour`, or in one grey from 0 to 1, which the material's colour is multiplied by: 1 leaves it as it is. */
export function painted(shape: BufferGeometry, colour: Color | number) {
  const values = new Float32Array(shape.getAttribute("position").count * 3);
  if (typeof colour === "number") values.fill(colour);
  else for (let at = 0; at < values.length; at += 3) colour.toArray(values, at);
  shape.setAttribute("color", new Float32BufferAttribute(values, 3));
  return shape;
}

/** A shape moved so its centre is at x, y, z, turned `turn` around Z. */
export const placed = (shape: BufferGeometry, x: number, y: number, z: number, turn = 0) => shape.applyMatrix4(new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), turn), new Vector3(1, 1, 1)));

/** Shapes merged into one, ready to be drawn many times. */
export function merge(shapes: BufferGeometry[]): BufferGeometry {
  const merged = mergeGeometries(shapes.map((shape) => (shape.index ? shape.toNonIndexed() : shape)));
  for (const shape of shapes) shape.dispose();
  return merged;
}

/** One-off pieces, gathered by material and merged into one mesh each: four walls in one material are one draw. */
export class Props {
  private readonly shapes = new Map<Material, BufferGeometry[]>();

  /** Adds `shape`, placed by `place`, drawn in `material`. */
  add(shape: BufferGeometry, material: Material, place?: Matrix4) {
    const copy = shape.clone();
    if (place) copy.applyMatrix4(place);
    const list = this.shapes.get(material);
    if (list) list.push(copy);
    else this.shapes.set(material, [copy]);
  }

  /** One mesh for each material. */
  meshes(): Mesh[] {
    return [...this.shapes].map(([material, list]) => new Mesh(merge(list), material));
  }
}
