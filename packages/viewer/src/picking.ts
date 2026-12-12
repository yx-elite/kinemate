import { type Intersection, InstancedMesh, Matrix3, Matrix4, Mesh, type Object3D, type Raycaster, Sphere, type Vector3 } from "three";
import { acceleratedRaycast, MeshBVH } from "three-mesh-bvh";
import type { PartIndex, Piece } from "./part-index.ts";
import type { Face } from "./placement.ts";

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

/** Whether a piece is hidden: the ray goes through it. */
export type Hides = (piece: Piece) => boolean;

/** What the ray meets, nearest first, up to the ray's `far`, but the pieces `hides` says are hidden. */
export function hits(model: Object3D, raycaster: Raycaster, hides: Hides) {
  model.updateWorldMatrix(true, true);
  return meets(model, raycaster, hides);
}

/** As `hits`, for a model whose places are up to date: for many rays at once, which update them once. */
export function meets(model: Object3D, raycaster: Raycaster, hides: Hides) {
  prepare(model, raycaster);
  return raycaster.intersectObject(model, true).filter((hit): hit is Intersection<Mesh> => hit.object instanceof Mesh && !hides({ mesh: hit.object, copy: hit.instanceId }));
}

/**
 * Gives the shapes of `model` their search trees ahead of time, a few at a time while `more` says
 * there is time left. Says whether every shape has one. Many rays at once, such as those that look
 * for what is in the way, would otherwise build the trees of half the machine in one go.
 */
export function prepareSome(model: Object3D, more: () => boolean): boolean {
  const meshes: Mesh[] = [];
  model.traverse((mesh) => {
    if (mesh instanceof Mesh && !mesh.geometry.boundsTree) meshes.push(mesh);
  });
  for (const mesh of meshes) {
    if (!more()) return false;
    if (!mesh.geometry.boundsTree) mesh.geometry.boundsTree = new MeshBVH(mesh.geometry);
  }
  return true;
}

const NONE: Hides = () => false;

/** The path of the part the ray meets first, if it meets one. A hidden part lets the ray through. */
export function pick(model: Object3D, parts: PartIndex, raycaster: Raycaster, hides = NONE): string | undefined {
  for (const hit of hits(model, raycaster, hides)) {
    const path = parts.pathOf({ mesh: hit.object, copy: hit.instanceId });
    if (path !== undefined) return path;
  }
}

const place = new Matrix4();
const turn = new Matrix3();

/** The normal of the face `hit` met, in the scene, of length 1, facing the ray that met it. */
function normalOf(hit: Intersection, raycaster: Raycaster): Vector3 {
  place.copy(hit.object.matrixWorld);
  if (hit.object instanceof InstancedMesh && hit.instanceId !== undefined) place.multiply(hit.object.getMatrixAt(hit.instanceId, new Matrix4()));
  // Through the normal matrix: a squeezed mesh, such as a compressed one, turns a normal another way than a point.
  const normal = hit.face!.normal.clone().applyMatrix3(turn.getNormalMatrix(place)).normalize();
  // A face seen from behind, such as one drawn the wrong way round, still faces the one who clicked it.
  return normal.dot(raycaster.ray.direction) > 0 ? normal.negate() : normal;
}

/** A face the ray met, and the point `at` where it met it, in the scene. */
export type FaceHit = Face & { at: Vector3 };

/** The face the ray meets first: its height, its normal and the point met, in the scene. Undefined when the ray meets no face. A hidden part lets the ray through. */
export function faceAt(model: Object3D, raycaster: Raycaster, hides = NONE): FaceHit | undefined {
  const [hit] = hits(model, raycaster, hides);
  if (!hit?.face) return undefined;
  const { x, y, z } = normalOf(hit, raycaster);
  return { height: hit.point.z, normal: [x, y, z], at: hit.point };
}
