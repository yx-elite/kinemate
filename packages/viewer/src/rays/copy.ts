import { BufferAttribute, type BufferGeometry, Color, InstancedMesh, type Material, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, type Object3D, Vector3 } from "three";
import { createFloors } from "./floor.ts";
import { tracedShape } from "./shape.ts";
import { createSkins } from "./skins.ts";

// What the ray tracer draws is a copy of the stage: it has a graphics device of its own, and turns each
// solid's corners into an order that is quick to search. The copy holds only what shows.

/** The attributes that a material's own picture or colours need, beside the ones every shape has. */
const OWN = ["uv", "color"] as const;

/** `shape` as it is, with plain numbers: a model file packs them into whole ones. */
function plainShape(shape: BufferGeometry, size: Vector3): BufferGeometry {
  const made = tracedShape(shape, size, false);
  const { index } = shape;
  const count = index?.count ?? shape.getAttribute("position").count;
  for (const name of OWN) {
    const from = shape.getAttribute(name);
    if (!from) continue;
    // The copy's corners come in the order the triangles name them, some of them more than once.
    const { itemSize } = from;
    const into = new Float32Array(made.getAttribute("position").count * itemSize);
    for (let at = 0; at < count; at++) {
      const [own, copy] = [index?.getX(at) ?? at, made.index!.getX(at)];
      for (let part = 0; part < itemSize; part++) into[copy * itemSize + part] = from.getComponent(own, part);
    }
    made.setAttribute(name, new BufferAttribute(into, itemSize));
  }
  return made;
}

/** Copies stage things for the ray tracer, and frees what it made. Shapes are copied once and kept. */
export function createCopier() {
  const shapes = new Map<string, BufferGeometry>();
  const materials = new Map<Material, Material | undefined>();
  const skins = createSkins();
  const floors = createFloors();
  const place = new Matrix4();
  const own = new Matrix4();
  const big = new Vector3();

  function materialOf(own: Material, ground: Color | undefined): Material | undefined {
    if (own instanceof MeshStandardMaterial) {
      if (own.name === "floor") return floors.of(ground);
      if (own.name === "yard") return floors.of();
      if (own.name === "paint") return floors.of(ground, own.color);
      return skins.of(own);
    }
    // What glows, such as a lamp or a roof window.
    if (own instanceof MeshBasicMaterial && !own.transparent) return new MeshStandardMaterial({ color: 0, emissive: new Color(own.color) });
    return undefined;
  }

  return {
    /** The solids of `things` that show, each where it stands in the scene. */
    copy(things: readonly Object3D[]): Mesh[] {
      const pieces: { piece: Mesh; look: Material }[] = [];
      for (const thing of things)
        thing.traverseVisible((piece) => {
          if (piece instanceof Mesh && !Array.isArray(piece.material)) pieces.push({ piece, look: piece.material as Material });
        });
      // Epoxy is the smooth floor of the two (`FLOORS` in `factory/hall.ts`).
      const floor = pieces.find(({ look }) => look.name === "floor")?.look as MeshStandardMaterial | undefined;
      const ground = floor && floor.roughness < 0.5 ? floor.color : undefined;
      const made: Mesh[] = [];
      for (const { piece, look } of pieces) {
        if (!materials.has(look)) materials.set(look, materialOf(look, ground));
        const material = materials.get(look);
        if (!material) continue;
        // Where its copies stand, by how big they are: one shape is often drawn in many sizes. A hidden copy is shrunk to a point.
        const sizes = new Map<string, { size: Vector3; stands: Matrix4[]; tints: Color[] }>();
        const copies = piece instanceof InstancedMesh ? piece.count : 1;
        for (let copy = 0; copy < copies; copy++) {
          place.copy(piece.matrixWorld);
          if (piece instanceof InstancedMesh) {
            piece.getMatrixAt(copy, own);
            place.multiply(own);
          }
          if (Math.abs(place.determinant()) < 1e-18) continue;
          const size = big.setFromMatrixScale(place).toArray().map((one) => Number(one.toPrecision(2)));
          const key = `${piece.geometry.uuid} ${size}`;
          if (!sizes.has(key)) sizes.set(key, { size: new Vector3(...size), stands: [], tints: [] });
          const found = sizes.get(key)!;
          found.stands.push(place.clone().scale(new Vector3(1, 1, 1).divide(found.size)));
          if (piece instanceof InstancedMesh && piece.instanceColor) {
            const tint = new Color();
            piece.getColorAt(copy, tint);
            found.tints.push(tint);
          }
        }
        const laid = look.name === "floor" || look.name === "yard" || look.name === "paint";
        const plain = laid || look instanceof MeshBasicMaterial || (look instanceof MeshStandardMaterial && !!(look.map || look.alphaMap || look.vertexColors || look.transparent));
        for (const [key, { size, stands, tints }] of sizes) {
          if (!shapes.has(key)) shapes.set(key, plain ? plainShape(piece.geometry, size) : tracedShape(piece.geometry, size));
          made.push(...(laid ? floorOf(shapes.get(key)!, material, stands) : [solidOf(shapes.get(key)!, material, stands, tints)]));
        }
      }
      return made;
    },
    dispose() {
      for (const shape of shapes.values()) shape.dispose();
      for (const material of materials.values()) material?.dispose();
      shapes.clear();
      materials.clear();
      skins.dispose();
      floors.dispose();
    },
  };
}

/** One solid, or many of the same shape, each with its own colour where there are `tints`. */
function solidOf(shape: BufferGeometry, material: Material, stands: Matrix4[], tints: Color[]): Mesh {
  if (stands.length === 1 && tints.length === 0) return standing(new Mesh(shape, material), stands[0]!);
  const mesh = new InstancedMesh(shape, material, stands.length);
  stands.forEach((stand, copy) => mesh.setMatrixAt(copy, stand));
  tints.forEach((tint, copy) => mesh.setColorAt(copy, tint));
  mesh.matrixAutoUpdate = false;
  return mesh;
}

/** The floor and its lines wear one pattern, whatever pieces they are made of: it lies in the hall, not on each of them. */
function floorOf(shape: BufferGeometry, material: Material, stands: Matrix4[]): Mesh[] {
  const at = new Vector3();
  return stands.map((stand) => {
    const own = shape.clone();
    const corners = own.getAttribute("position");
    const uv = new Float32Array(corners.count * 2);
    for (let corner = 0; corner < corners.count; corner++) {
      at.fromBufferAttribute(corners, corner).applyMatrix4(stand);
      uv.set([at.x, at.y], corner * 2);
    }
    own.setAttribute("uv", new BufferAttribute(uv, 2));
    return standing(new Mesh(own, material), stand);
  });
}

function standing(mesh: Mesh, stand: Matrix4): Mesh {
  mesh.matrixAutoUpdate = false;
  mesh.matrix.copy(stand);
  return mesh;
}
