import { type BufferGeometry, InstancedMesh, Matrix4, Mesh, type Object3D, Sphere } from "three";
import { MeshBVH } from "three-mesh-bvh";
import type { Piece } from "./part-index.ts";
import type { Hides } from "./picking.ts";

/** A piece of the model where it stands: what brings it into the scene and back, and a ball round it, to rule it out quickly. */
export type Placed = Piece & { toScene: Matrix4; toMesh: Matrix4; ball: Sphere };

/** The search tree of a shape, built the first time it is asked for. */
export const treeOf = (geometry: BufferGeometry) => (geometry.boundsTree ??= new MeshBVH(geometry)) as MeshBVH;

/** Every piece of `model` that shows, where it stands now, but those `hides` says are hidden. The model's places must be up to date. */
export function placedIn(model: Object3D, hides: Hides): Placed[] {
  const found: Placed[] = [];
  const add = (mesh: Mesh, copy?: number) => {
    if (hides({ mesh, copy })) return;
    const { geometry } = mesh;
    const toScene = mesh.matrixWorld.clone();
    if (mesh instanceof InstancedMesh && copy !== undefined) toScene.multiply(mesh.getMatrixAt(copy, new Matrix4()));
    if (!geometry.boundingSphere) geometry.computeBoundingSphere();
    found.push({ mesh, copy, toScene, toMesh: toScene.clone().invert(), ball: geometry.boundingSphere!.clone().applyMatrix4(toScene) });
  };
  model.traverse((mesh) => {
    if (!(mesh instanceof Mesh)) return;
    if (!(mesh instanceof InstancedMesh)) add(mesh);
    else for (let copy = 0; copy < mesh.count; copy++) add(mesh, copy);
  });
  return found;
}
