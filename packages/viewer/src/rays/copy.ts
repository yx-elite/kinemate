import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  InstancedMesh,
  type Material,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  type Object3D,
  Vector3,
} from "three";
import { SPAN } from "./floor.ts";

// What the ray tracer draws is a copy of the stage: it has a graphics device of its own, and turns each
// solid's corners into an order that is quick to search. The copy holds only what shows.

/** The numbers of `from` as plain ones: a model file packs them into whole numbers. */
function plain(from: BufferAttribute, count: number) {
  const { itemSize } = from;
  const made = new Float32Array(count * itemSize);
  for (let at = 0; at < count; at++) for (let part = 0; part < itemSize; part++) made[at * itemSize + part] = from.getComponent(at, part);
  return new BufferAttribute(made, itemSize);
}

/** `shape` with only what the ray tracer reads. */
function shapeOf(shape: BufferGeometry): BufferGeometry {
  const made = new BufferGeometry();
  for (const name of ["position", "normal", "uv"]) {
    const from = shape.getAttribute(name);
    if (from) made.setAttribute(name, plain(from as BufferAttribute, from.count));
  }
  if (!made.getAttribute("normal")) made.computeVertexNormals();
  const { index } = shape;
  const count = index?.count ?? shape.getAttribute("position").count;
  made.setIndex(new BufferAttribute(Uint32Array.from({ length: count }, (_, at) => index?.getX(at) ?? at), 1));
  return made;
}

/** Paint has a clear coat over it, and so has painted sheet metal. */
const COAT = { clearcoat: 0.35, clearcoatRoughness: 0.15 };

/** `own` as light meets it. Without one, it shows nothing. */
function materialOf(own: Material, glow: number): Material | undefined {
  if (own instanceof MeshStandardMaterial) {
    const made = new MeshPhysicalMaterial({ color: own.color, roughness: own.roughness, metalness: own.metalness, map: own.map, side: own.clippingPlanes ? DoubleSide : own.side });
    if (own.transparent) return Object.assign(made, { transmission: 0.95, roughness: 0.03, thickness: 0, metalness: 0 });
    const { r, g, b } = own.color;
    if (own.metalness < 0.1 && Math.max(r, g, b) - Math.min(r, g, b) > 0.1 && !own.map) Object.assign(made, COAT);
    return made;
  }
  // What glows, such as a lamp or a roof window.
  if (own instanceof MeshBasicMaterial && !own.transparent) return new MeshStandardMaterial({ color: 0, emissive: new Color(own.color), emissiveIntensity: glow });
  return undefined;
}

/** Copies stage things for the ray tracer, and frees what it made. Shapes are copied once and kept. */
export function createCopier() {
  const shapes = new Map<BufferGeometry, BufferGeometry>();
  const materials = new Map<Material, Material | undefined>();
  const place = new Matrix4();
  const tint = new Color();
  return {
    /** The solids of `things` that show, each where it stands in the scene. What glows is `glow` times as bright as its colour. */
    copy(things: readonly Object3D[], glow = 1, floor?: { material: Material; middle: Vector3 }): Mesh[] {
      const made: Mesh[] = [];
      for (const thing of things)
        thing.traverseVisible((piece) => {
          if (!(piece instanceof Mesh) || Array.isArray(piece.material)) return;
          const own = piece.material as Material;
          if (!materials.has(own)) materials.set(own, floor && own.name === "floor" ? floor.material : materialOf(own, glow));
          const material = materials.get(own);
          if (!material) return;
          // A hidden copy is shrunk to a point.
          const stands: Matrix4[] = [];
          const tints: number[] = [];
          if (piece instanceof InstancedMesh)
            for (let copy = 0; copy < piece.count; copy++) {
              piece.getMatrixAt(copy, place);
              place.premultiply(piece.matrixWorld);
              if (Math.abs(place.determinant()) > 1e-18) stands.push(place.clone()), tints.push(copy);
            }
          else if (Math.abs(piece.matrixWorld.determinant()) > 1e-18) stands.push(piece.matrixWorld);
          if (stands.length === 0) return;
          if (!shapes.has(piece.geometry)) shapes.set(piece.geometry, shapeOf(piece.geometry));
          const shape = shapes.get(piece.geometry)!;
          // The painted floor lies over the hall from its middle, whatever pieces it is made of.
          if (floor && material === floor.material) {
            const corners = shape.getAttribute("position");
            const uv = new Float32Array(corners.count * 2);
            const at = new Vector3();
            for (let corner = 0; corner < corners.count; corner++) {
              at.fromBufferAttribute(corners, corner).applyMatrix4(stands[0]!).sub(floor.middle);
              uv.set([at.x / SPAN + 0.5, at.y / SPAN + 0.5], corner * 2);
            }
            shape.setAttribute("uv", new BufferAttribute(uv, 2));
          }
          const mesh = stands.length === 1 ? new Mesh(shape, material) : new InstancedMesh(shape, material, stands.length);
          mesh.matrixAutoUpdate = false;
          if (mesh instanceof InstancedMesh) stands.forEach((stand, copy) => mesh.setMatrixAt(copy, stand));
          else mesh.matrix.copy(stands[0]!);
          if (mesh instanceof InstancedMesh && piece instanceof InstancedMesh && piece.instanceColor)
            for (const [copy, from] of tints.entries()) {
              piece.getColorAt(from, tint);
              mesh.setColorAt(copy, tint);
            }
          made.push(mesh);
        });
      return made;
    },
    dispose() {
      for (const shape of shapes.values()) shape.dispose();
      for (const material of materials.values()) material?.dispose();
      shapes.clear();
      materials.clear();
    },
  };
}
