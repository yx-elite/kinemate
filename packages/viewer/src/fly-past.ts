import { Box3, Matrix4, Sphere, type Vector3 } from "three";
import { type Placed, treeOf } from "./placed.ts";

/** How far in front of a camera a part is close, as a share of how far away it looks. */
const CLOSE = 0.3;
/** How far to each side of where the camera looks a part is still in the way, as the same share. */
const BESIDE = 0.08;

/** The space right in front of a camera at `position` that looks at `target`: where it stands, and a ball round it to rule parts out quickly. */
function spaceBefore({ position, target }: { position: Vector3; target: Vector3 }, up: Vector3) {
  const away = position.distanceTo(target);
  // A camera looks along its own -z.
  const box = new Box3();
  box.min.set(-BESIDE, -BESIDE, -CLOSE).multiplyScalar(away);
  box.max.set(BESIDE, BESIDE, 0).multiplyScalar(away);
  const place = new Matrix4().lookAt(position, target, up).setPosition(position);
  return { box, place, ball: box.getBoundingSphere(new Sphere()).applyMatrix4(place) };
}

/** Whether a camera that goes through `places`, in the scene, flies past one of `pieces` so close that it sweeps across the picture, or goes through one. */
export function fliesPast(pieces: readonly Placed[], places: readonly { position: Vector3; target: Vector3 }[], up: Vector3): boolean {
  const spaces = places.map((place) => spaceBefore(place, up));
  return pieces.some(({ mesh, toMesh, ball }) =>
    spaces.some((space) => ball.intersectsSphere(space.ball) && treeOf(mesh.geometry).intersectsBox(space.box, toMesh.clone().multiply(space.place))),
  );
}
