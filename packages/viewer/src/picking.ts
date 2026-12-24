import { type Intersection, InstancedMesh, Matrix3, Matrix4, Mesh, type Object3D, type Raycaster, Sphere, Triangle, Vector3 } from "three";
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

/** Puts in `place` where the shape `hit` met stands in the scene: its own copy, when it is drawn many times. */
function placeOf(hit: Intersection) {
  place.copy(hit.object.matrixWorld);
  if (hit.object instanceof InstancedMesh && hit.instanceId !== undefined) place.multiply(hit.object.getMatrixAt(hit.instanceId, new Matrix4()));
}

/** The normal of the face `hit` met, in the scene, of length 1, facing the ray that met it. */
function normalOf(hit: Intersection, raycaster: Raycaster): Vector3 {
  placeOf(hit);
  // Through the normal matrix: a squeezed mesh, such as a compressed one, turns a normal another way than a point.
  const normal = hit.face!.normal.clone().applyMatrix3(turn.getNormalMatrix(place)).normalize();
  // A face seen from behind, such as one drawn the wrong way round, still faces the one who clicked it.
  return normal.dot(raycaster.ray.direction) > 0 ? normal.negate() : normal;
}

/**
 * A face the ray met, and the point `at` where it met it, in the scene. `middle` works out the
 * middle of the flat face around that point, only when asked, since it reads the whole shape.
 */
export type FaceHit = Face & { at: Vector3; middle?: () => Vector3 };

/** The face the ray meets first: its height, its normal and the point met, in the scene. Undefined when the ray meets no face. A hidden part lets the ray through. */
export function faceAt(model: Object3D, raycaster: Raycaster, hides = NONE): FaceHit | undefined {
  const [hit] = hits(model, raycaster, hides);
  if (!hit?.face) return undefined;
  const normal = normalOf(hit, raycaster);
  const { x, y, z } = normal;
  return { height: hit.point.z, normal: [x, y, z], at: hit.point, middle: () => flatMiddle(hit, normal) };
}

/** How far a triangle may stand from the face's plane, and still be part of the flat face: 0.1 mm. */
const FLAT = 1e-4;

/**
 * The middle of the flat face `hit` met, in the scene: the middle by area of every triangle of the
 * shape that lies in the same plane and faces the same way, `normal`. The end of a pin or a shaft is
 * a disc, so its middle is on the pin's axis. The point met itself, when the shape has no triangles.
 */
export function flatMiddle(hit: Intersection<Mesh>, normal: Vector3): Vector3 {
  placeOf(hit);
  const position = hit.object.geometry.getAttribute("position");
  const index = hit.object.geometry.getIndex();
  const count = index ? index.count : position.count;
  const plane = normal.dot(hit.point);
  const triangle = new Triangle();
  const facing = new Vector3();
  const centre = new Vector3();
  const sum = new Vector3();
  let area = 0;
  const corner = (at: number, into: Vector3) => into.fromBufferAttribute(position, index ? index.getX(at) : at).applyMatrix4(place);
  for (let at = 0; at + 2 < count; at += 3) {
    corner(at, triangle.a);
    corner(at + 1, triangle.b);
    corner(at + 2, triangle.c);
    if (Math.abs(normal.dot(triangle.a) - plane) > FLAT || Math.abs(normal.dot(triangle.b) - plane) > FLAT || Math.abs(normal.dot(triangle.c) - plane) > FLAT) continue;
    // Either way round: a face drawn the wrong way round still lies in the plane.
    if (Math.abs(triangle.getNormal(facing).dot(normal)) < 0.999) continue;
    const size = triangle.getArea();
    sum.addScaledVector(triangle.getMidpoint(centre), size);
    area += size;
  }
  return area > 0 ? sum.divideScalar(area) : hit.point.clone();
}
