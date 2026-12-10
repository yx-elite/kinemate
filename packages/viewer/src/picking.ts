import { InstancedMesh, Mesh, type Object3D, type Raycaster, Sphere } from "three";
import { acceleratedRaycast, MeshBVH } from "three-mesh-bvh";
import type { PartIndex } from "./part-index.ts";

// Every mesh asks its search tree first, when it has one. A copy of a mesh drawn many times is
// tested through a mesh three.js keeps for itself, so this has to be set for all meshes.
Mesh.prototype.raycast = acceleratedRaycast;

const sphere = new Sphere();

/**
 * Gives every shape the ray may meet a search tree over its triangles, once. Without one, a click
 * tests every triangle of the shape. Only shapes near the ray get one, so a click on a big machine
 * prepares a few shapes and never all of them.
 */
function prepare(model: Object3D, raycaster: Raycaster) {
  model.traverse((mesh) => {
    if (!(mesh instanceof Mesh) || mesh.geometry.boundsTree) return;
    if (mesh instanceof InstancedMesh) {
      if (!mesh.boundingSphere) mesh.computeBoundingSphere();
      sphere.copy(mesh.boundingSphere!);
    } else {
      if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
      sphere.copy(mesh.geometry.boundingSphere!);
    }
    if (raycaster.ray.intersectsSphere(sphere.applyMatrix4(mesh.matrixWorld))) mesh.geometry.boundsTree = new MeshBVH(mesh.geometry);
  });
}

/** The path of the part the ray meets first, if it meets one. */
export function pick(model: Object3D, parts: PartIndex, raycaster: Raycaster): string | undefined {
  model.updateWorldMatrix(true, true);
  prepare(model, raycaster);
  for (const hit of raycaster.intersectObject(model, true)) {
    const path = hit.object instanceof Mesh ? parts.pathOf({ mesh: hit.object, copy: hit.instanceId }) : undefined;
    if (path !== undefined) return path;
  }
}
