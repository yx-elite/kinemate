import { stageMark } from "@kinemate/design/tokens";
import { BufferAttribute, type BufferGeometry, Color, DoubleSide, InstancedMesh, type Material, Matrix4, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, type Object3D, Vector3 } from "three";
import { MeshBVH, SAH } from "three-mesh-bvh";
import { createFloors } from "./floor.ts";
import { breathe } from "./noise.ts";
import { tracedShape } from "./shape.ts";
import { boardLike, createSkins } from "./skins.ts";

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

/** What was found of each shape: it takes a look at every triangle. */
const timbers = new WeakMap<BufferGeometry, boolean>();
/** Whether a brown shape is made of wood: a plank is much longer than wide, and a pallet is mostly gaps. A box fills the room it takes. */
export function isTimber(shape: BufferGeometry): boolean {
  const known = timbers.get(shape);
  if (known !== undefined) return known;
  if (!shape.boundingBox) shape.computeBoundingBox();
  const size = shape.boundingBox!.getSize(new Vector3());
  const [, wide, long] = size.toArray().sort((a, b) => a - b);
  const position = shape.getAttribute("position");
  const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
  const count = shape.index?.count ?? position.count;
  const corner = (at: number, into: Vector3) => into.fromBufferAttribute(position, shape.index?.getX(at) ?? at);
  // What each triangle spans with the origin adds up to what the shape holds.
  let holds = 0;
  for (let at = 0; at < count; at += 3) holds += corner(at, a).dot(corner(at + 1, b).cross(corner(at + 2, c))) / 6;
  const timber = long! > 3 * wide! || Math.abs(holds) < 0.7 * size.x * size.y * size.z;
  timbers.set(shape, timber);
  return timber;
}

/** What a material looks like, excluding live fade opacity which updates in place. */
const looksOf = (own: Material) => {
  const glass = (own.userData.kmGlass as { value: number } | undefined)?.value;
  if (glass !== undefined) return glass <= 0.01 ? "glass-off" : `glass:${own.uuid}`;
  const fade = (own.userData.kmFade as { value: number } | undefined)?.value;
  const fading = fade !== undefined ? (fade <= 0.01 ? " fade-off" : fade < 0.99 && own.userData.kmOpaque === true ? ` fade-mid:${own.uuid}` : ` fade-solid:${own.userData.kmOpaque === true ? 1 : 0}`) : "";
  if (own instanceof MeshStandardMaterial) return `${[own.uuid, own.color.getHex(), own.roughness, own.metalness, own.opacity, own.transparent, own.side, own.userData.finish].join()}${fading}`;
  return own instanceof MeshBasicMaterial ? `${own.uuid} ${own.color.toArray()}` : own.uuid;
};

/** The live opacity of a glass or fading material when transparent, or undefined when static/opaque. */
const fadeOpacityOf = (own: Material): number | undefined => {
  const glass = (own.userData.kmGlass as { value: number } | undefined)?.value;
  if (glass !== undefined) return glass <= 0.01 ? undefined : 0.18 * glass;
  const fade = (own.userData.kmFade as { value: number } | undefined)?.value;
  if (fade === undefined || fade <= 0.01) return undefined;
  if (own instanceof MeshStandardMaterial) {
    if (own.userData.finish === "light-beam") return 0.12 * fade;
    if (own.userData.kmOpaque === true) return fade < 0.99 ? fade : undefined;
    return own.opacity * fade;
  }
  return undefined;
};

/** One entry of the last synced scene, to tell whether only transforms or fade opacities changed. */
type Entry = { looks: string; shapeKey: string; laid: boolean; count: number; tintsKey: string; shadow: boolean; stands?: Matrix4[] };

/** Copies stage things for the ray tracer, and frees what it made. A shape and a material are kept while they show. */
export function createCopier() {
  const shapes = new Map<string, BufferGeometry>();
  const materials = new Map<string, Material | undefined>();
  const skins = createSkins();
  const floors = createFloors();
  const place = new Matrix4();
  const own = new Matrix4();
  const big = new Vector3();
  let last: { entries: Entry[]; meshes: Mesh[] } | undefined;

  function materialOf(own: Material, ground: Color | undefined, timber: boolean): Material | undefined {
    const glass = (own.userData.kmGlass as { value: number } | undefined)?.value;
    if (glass !== undefined) {
      if (glass <= 0.01) return undefined;
      return new MeshPhysicalMaterial({ color: stageMark.glass, transparent: true, opacity: 0.18 * glass, roughness: 0.12, side: DoubleSide });
    }
    if (own instanceof MeshStandardMaterial) {
      const fade = (own.userData.kmFade as { value: number } | undefined)?.value;
      if (fade !== undefined && fade <= 0.01) return undefined;
      if (own.name === "floor") return floors.of(ground);
      if (own.name === "yard") return floors.of();
      if (own.name === "paint") return floors.of(ground, own.color);
      return skins.of(own, timber);
    }
    // What glows, such as a lamp or a roof window.
    if (own instanceof MeshBasicMaterial && !own.transparent) return new MeshStandardMaterial({ color: 0, emissive: new Color(own.color) });
    return undefined;
  }

  /**
   * Syncs `things` into meshes for the ray tracer. When the same shapes, materials and instance counts
   * show as last time, updates their matrices and live fade opacities in place (`rebuilt: false`) so
   * the tracer can use `updateTransforms()` / `updateMaterials()` instead of rebuilding the whole scene.
   */
  async function sync(things: readonly Object3D[], stopped: () => boolean): Promise<{ meshes: Mesh[]; rebuilt: boolean; materialsChanged: boolean }> {
    const used = new Set<string>();
    const pieces: { piece: Mesh; look: Material }[] = [];
    for (const thing of things)
      thing.traverseVisible((piece) => {
        // What only the sun sees casts a shadow and isn't there.
        if (piece instanceof Mesh && !Array.isArray(piece.material) && piece.layers.isEnabled(0)) pieces.push({ piece, look: piece.material as Material });
      });
    // Epoxy is the smooth floor of the two (`FLOORS` in `factory/hall.ts`).
    const floor = pieces.find(({ look }) => look.name === "floor")?.look as MeshStandardMaterial | undefined;
    const ground = floor && floor.roughness < 0.5 ? floor.color : undefined;
    const items: { looks: string; shapeKey: string; laid: boolean; plain: boolean; shadow: boolean; opacity?: number; material: Material; piece: Mesh; size: Vector3; stands: Matrix4[]; tints: Color[]; tintsKey: string }[] = [];
    for (const { piece, look } of pieces) {
      await breathe();
      if (stopped()) return { meshes: [], rebuilt: true, materialsChanged: false };
      const timber = look instanceof MeshStandardMaterial && boardLike(look.color) && isTimber(piece.geometry);
      // Paint wears off, down to the floor under it.
      const looks = `${looksOf(look)} ${timber} ${look.name === "paint" && ground?.getHex()}`;
      used.add(looks);
      if (!materials.has(looks)) materials.set(looks, materialOf(look, ground, timber));
      const material = materials.get(looks);
      if (!material) continue;
      const laid = look.name === "floor" || look.name === "yard" || look.name === "paint";
      const isGlass = look.userData.kmGlass !== undefined;
      const fade = (look.userData.kmFade as { value: number } | undefined)?.value;
      const shadow = !isGlass && (fade === undefined || fade > 0.5);
      const opacity = fadeOpacityOf(look);
      const plain = laid || isGlass || look instanceof MeshBasicMaterial || (look instanceof MeshStandardMaterial && !!(look.map || look.alphaMap || look.vertexColors || (look.transparent && look.userData.kmOpaque !== true)));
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
        const key = `${piece.geometry.uuid} ${size} ${plain}`;
        if (!sizes.has(key)) sizes.set(key, { size: new Vector3(...size), stands: [], tints: [] });
        const found = sizes.get(key)!;
        found.stands.push(place.clone().scale(new Vector3(1, 1, 1).divide(found.size)));
        if (piece instanceof InstancedMesh && piece.instanceColor) {
          const tint = new Color();
          piece.getColorAt(copy, tint);
          found.tints.push(tint);
        }
      }
      for (const [shapeKey, { size, stands, tints }] of sizes) {
        used.add(shapeKey);
        const tintsKey = tints.length > 0 ? tints.map((tint) => tint.getHex()).join(",") : "";
        items.push({ looks, shapeKey, laid, plain, shadow, opacity, material, piece, size, stands, tints, tintsKey });
      }
    }

    const same =
      last !== undefined &&
      last.entries.length === items.length &&
      items.every((item, at) => {
        const prev = last!.entries[at]!;
        if (prev.looks !== item.looks || prev.shapeKey !== item.shapeKey || prev.laid !== item.laid || prev.count !== item.stands.length || prev.tintsKey !== item.tintsKey || prev.shadow !== item.shadow) return false;
        if (item.laid && (!prev.stands || prev.stands.length !== item.stands.length || !prev.stands.every((stand, i) => stand.equals(item.stands[i]!)))) return false;
        return true;
      });

    if (same) {
      let meshAt = 0;
      let materialsChanged = false;
      for (const item of items) {
        if (item.laid) {
          meshAt += item.stands.length;
          continue;
        }
        const mesh = last!.meshes[meshAt++]!;
        if (item.opacity !== undefined && !Array.isArray(mesh.material) && Math.abs(mesh.material.opacity - item.opacity) > 1e-4) {
          mesh.material.opacity = item.opacity;
          materialsChanged = true;
        }
        if (mesh instanceof InstancedMesh) {
          for (let copy = 0; copy < item.stands.length; copy++) mesh.setMatrixAt(copy, item.stands[copy]!);
          mesh.instanceMatrix.needsUpdate = true;
        } else {
          mesh.matrix.copy(item.stands[0]!);
          mesh.matrixWorldNeedsUpdate = true;
        }
      }
      return { meshes: last!.meshes, rebuilt: false, materialsChanged };
    }

    const made: Mesh[] = [];
    const entries: Entry[] = [];
    for (const item of items) {
      if (item.opacity !== undefined && Math.abs(item.material.opacity - item.opacity) > 1e-4) item.material.opacity = item.opacity;
      if (!shapes.has(item.shapeKey)) {
        const shape = item.plain ? plainShape(item.piece.geometry, item.size) : tracedShape(item.piece.geometry, item.size);
        // The tracer would make every search tree at once, and hold the page up for it.
        shape.boundsTree = new MeshBVH(shape, { strategy: SAH, targetLeafSize: 5 } as never);
        shapes.set(item.shapeKey, shape);
      }
      const built = item.laid ? floorOf(shapes.get(item.shapeKey)!, item.material, item.stands) : [solidOf(shapes.get(item.shapeKey)!, item.material, item.stands, item.tints)];
      if (!item.shadow) for (const mesh of built) (mesh as Mesh & { visibleToShadowRays?: boolean }).visibleToShadowRays = false;
      made.push(...built);
      entries.push({ looks: item.looks, shapeKey: item.shapeKey, laid: item.laid, count: item.stands.length, tintsKey: item.tintsKey, shadow: item.shadow, ...(item.laid && { stands: item.stands }) });
    }
    for (const [key, shape] of shapes) if (!used.has(key)) shape.dispose(), shapes.delete(key);
    for (const [key, material] of materials) if (!used.has(key)) material && !floors.has(material) && material.dispose(), materials.delete(key);
    last = { entries, meshes: made };
    return { meshes: made, rebuilt: true, materialsChanged: false };
  }

  return {
    /** Makes what every copy needs, once. Before the first one. */
    async ready() {
      await skins.ready();
      await floors.ready();
    },
    /** `shape`, which lies in the scene as it is, of bare concrete. */
    concrete: (shape: BufferGeometry) => floorOf(plainShape(shape, new Vector3(1, 1, 1)), floors.of(), [new Matrix4()])[0]!,
    sync,
    /** The solids of `things` that show, each where it stands in the scene. A copy that `stopped` has only some of them. */
    async copy(things: readonly Object3D[], stopped: () => boolean): Promise<Mesh[]> {
      last = undefined;
      return (await sync(things, stopped)).meshes;
    },
    dispose() {
      last = undefined;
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
