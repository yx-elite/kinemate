import { FAR_SHAPE } from "@kinemate/schema";
import { BufferAttribute, BufferGeometry, InstancedMesh, InterleavedBufferAttribute, MathUtils, Matrix4, Mesh, type Object3D, type PerspectiveCamera, Sphere, Vector3 } from "three";
import type { PartIndex } from "./part-index.ts";

/** How far a shape's surface may be from the real one on the screen, in the picture's own pixels, before anyone could see it. */
const UNSEEN = 1;
/** A far shape with more than this share of the real one's triangles saves nothing. */
const WORTH = 0.8;
/**
 * The least of its surface a far shape must keep to stand in for the real one. A wire of a fence is about as thick
 * as a far shape may be off, so there it goes flat: near enough by the measure, but the whole fence looks paler.
 */
const SURFACE = 0.7;

/**
 * Each drawn mesh of a model as it stood when it loaded, before anything moved or hid, by the path of its first part:
 * where it stands in the model, and the places of its copies in its own frame, for one drawn many times.
 */
export type Standing = ReadonlyMap<string, { mesh: Mesh; frame: Matrix4; places?: Float32Array }>;

/** How each mesh of `parts` stands in `model` now. */
export function standingOf(model: Object3D, parts: PartIndex): Standing {
  const standing = new Map<string, { mesh: Mesh; frame: Matrix4; places?: Float32Array }>();
  model.updateMatrixWorld(true);
  const inModel = model.matrixWorld.clone().invert();
  model.traverse((mesh) => {
    if (!(mesh instanceof Mesh)) return;
    const copy = mesh instanceof InstancedMesh ? 0 : undefined;
    const path = parts.pathOf({ mesh, copy });
    if (path === undefined) return;
    // A part of several materials has several meshes, in the same order in both files.
    const piece = parts.piecesOf(path).findIndex((piece) => piece.mesh === mesh && piece.copy === copy);
    const frame = new Matrix4().multiplyMatrices(inModel, mesh.matrixWorld);
    standing.set(`${path}#${piece}`, { mesh, frame, ...(mesh instanceof InstancedMesh && { places: new Float32Array(mesh.instanceMatrix.array) }) });
  });
  return standing;
}

/** Where a shape stands in the model, for a mesh drawn many times where its first copy does. */
const firstOf = ({ frame, places }: { frame: Matrix4; places?: Float32Array }) => (places ? new Matrix4().fromArray(places).premultiply(frame) : frame);

/** The corners of a shape as plain numbers, read straight from what the file packed: a whole machine is read while the page waits. */
export function placesOf(shape: BufferGeometry): Float32Array<ArrayBuffer> {
  const position = shape.getAttribute("position");
  const { array } = position;
  const [stride, offset] = position instanceof InterleavedBufferAttribute ? [position.data.stride, position.offset] : [position.itemSize, 0];
  // A packed place is a whole number that stands for a share of 1.
  const unit = position.normalized ? MathUtils.denormalize(1, array as Int16Array) : 1;
  const places = new Float32Array(position.count * 3);
  for (let corner = 0, to = 0, from = offset; corner < position.count; corner++, from += stride) {
    places[to++] = array[from] * unit;
    places[to++] = array[from + 1] * unit;
    places[to++] = array[from + 2] * unit;
  }
  return places;
}

/** The surface of the triangles that `index` makes of `places`. */
function surfaceOf(places: Float32Array, { array: index, count }: BufferAttribute): number {
  let surface = 0;
  for (let at = 0; at < count; at += 3) {
    const a = index[at] * 3;
    const b = index[at + 1] * 3;
    const c = index[at + 2] * 3;
    const ux = places[b] - places[a];
    const uy = places[b + 1] - places[a + 1];
    const uz = places[b + 2] - places[a + 2];
    const vx = places[c] - places[a];
    const vy = places[c + 1] - places[a + 1];
    const vz = places[c + 2] - places[a + 2];
    surface += Math.sqrt((uy * vz - uz * vy) ** 2 + (uz * vx - ux * vz) ** 2 + (ux * vy - uy * vx) ** 2) / 2;
  }
  return surface;
}

/** `far`'s shape, moved by `move` into the frame of the real shape `real`, or undefined when it can't stand in for it. */
function fitted(far: BufferGeometry, real: BufferGeometry, move: Matrix4): BufferGeometry | undefined {
  const [index, realIndex] = [far.getIndex(), real.getIndex()];
  const names = (shape: BufferGeometry) => Object.keys(shape.attributes).sort().join();
  if (!index || !realIndex || names(far) !== names(real) || index.count > realIndex.count * WORTH) return undefined;
  const places = placesOf(far);
  new BufferAttribute(places, 3).applyMatrix4(move);
  if (surfaceOf(places, index) < surfaceOf(placesOf(real), realIndex) * SURFACE) return undefined;
  const shape = new BufferGeometry();
  for (const name of Object.keys(far.attributes)) shape.setAttribute(name, far.getAttribute(name));
  shape.setAttribute("position", new BufferAttribute(places, 3));
  shape.setIndex(index);
  // The real shape's own, so nothing is left out of a picture by one and drawn by the other.
  if (!real.boundingSphere) real.computeBoundingSphere();
  shape.boundingSphere = real.boundingSphere;
  shape.boundingBox = real.boundingBox;
  return shape;
}

/**
 * Draws each mesh that is far enough away in the shape it has in the far model, which has about a
 * quarter of the triangles. The two files draw the same parts, and a far shape stays within
 * `FAR_SHAPE` of the real one, so how far away the camera is says whether anyone could see the
 * difference. The meshes keep their real shapes: only while a picture is drawn (`draw`) some wear the
 * other, so clicks, marks and boxes never meet it.
 */
export function createFarShapes() {
  /** Each mesh with a far shape: both shapes, and how big the difference and the mesh are, in metres. */
  const pairs = new Map<Mesh, { real: BufferGeometry; far: BufferGeometry; off: number; reach: number }>();
  /** The meshes that keep their real shape, such as those of the selected part, which its mark lies on. */
  let kept: ReadonlySet<Mesh> = new Set();
  const eye = new Vector3();
  const seen = new Vector3();
  const back = new Matrix4();
  const ball = new Sphere();

  /** Whether every copy of `mesh` is more than `distance` metres from the camera. */
  const beyond = (mesh: Mesh, distance: number, reach: number) => {
    if (!(mesh instanceof InstancedMesh)) return ball.copy(mesh.geometry.boundingSphere!).applyMatrix4(mesh.matrixWorld).distanceToPoint(eye) > distance;
    // Read straight from the list of places: a machine has thousands of copies, and this runs for every picture.
    seen.copy(eye).applyMatrix4(back.copy(mesh.matrixWorld).invert());
    const clear = (distance + reach) ** 2;
    const { array } = mesh.instanceMatrix;
    for (let at = 12, end = mesh.count * 16; at < end; at += 16) {
      if ((array[at] - seen.x) ** 2 + (array[at + 1] - seen.y) ** 2 + (array[at + 2] - seen.z) ** 2 < clear) return false;
    }
    return true;
  };

  const forget = () => {
    for (const { far } of pairs.values()) far.dispose();
    pairs.clear();
  };

  return {
    /** Takes the far shapes from `far`, for the meshes of `real`, the same machine's full model. */
    pair(far: Standing, real: Standing) {
      forget();
      const made = new Map<BufferGeometry, BufferGeometry | undefined>();
      for (const [key, own] of real) {
        const other = far.get(key);
        if (!other || other.places?.length !== own.places?.length) continue;
        const { mesh } = own;
        const frame = firstOf(own);
        const shape = mesh.geometry;
        // Both files store places as whole numbers in a frame of their own, so a far shape is moved into the real one's.
        if (!made.has(shape)) made.set(shape, fitted(other.mesh.geometry, shape, frame.clone().invert().multiply(firstOf(other))));
        const light = made.get(shape);
        if (!light) continue;
        const scale = frame.getMaxScaleOnAxis();
        const { center, radius } = shape.boundingSphere!;
        const reach = (center.length() + radius) * scale;
        pairs.set(mesh, { real: shape, far: light, off: Math.min(FAR_SHAPE.metres, 2 * radius * scale * FAR_SHAPE.share), reach });
      }
    },
    /** The lightest shape of `mesh`: its far one, or its own when it has none. */
    lightest: (mesh: Mesh) => pairs.get(mesh)?.far ?? mesh.geometry,
    /** Says which meshes keep their real shape however far away they are. */
    keep(meshes: Iterable<Mesh>) {
      kept = new Set(meshes);
    },
    /** Runs `draw`, with every mesh that is far enough from `camera` in its far shape. The picture is `height` pixels high. */
    draw(camera: PerspectiveCamera, height: number, draw: () => void) {
      const perMetre = (camera.projectionMatrix.elements[5] * height) / 2;
      eye.setFromMatrixPosition(camera.matrixWorld);
      const worn = [...pairs].filter(([mesh, { off, reach, real }]) => !real.hasAttribute("kmBeam") && !kept.has(mesh) && beyond(mesh, (off * perMetre) / UNSEEN, reach));
      for (const [mesh, { far }] of worn) mesh.geometry = far;
      try {
        draw();
      } finally {
        for (const [mesh, { real }] of worn) mesh.geometry = real;
      }
    },
    forget,
  };
}
