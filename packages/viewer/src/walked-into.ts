import { Box3, Matrix4, Sphere, Vector3 } from "three";
import { type Placed, treeOf } from "./placed.ts";

/** How wide a person who walks is, in metres: a shoulder's room to each side. */
const WIDE = 0.45;
/** What lies lower than this, in metres, such as a cable duct, a person steps over. */
const KNEE = 0.35;

/** The room a person `tall` metres high takes from `here` to `next`, with a ball round it to rule parts out quickly. */
function roomFor(here: Vector3, next: Vector3, up: Vector3, tall: number) {
  const ahead = next.clone().sub(here);
  ahead.addScaledVector(up, -ahead.dot(up));
  const box = new Box3(new Vector3(-WIDE / 2, KNEE, 0), new Vector3(WIDE / 2, Math.max(KNEE, tall), ahead.length()));
  ahead.normalize();
  const place = new Matrix4().makeBasis(up.clone().cross(ahead), up, ahead).setPosition(here);
  return { box, place, ball: box.getBoundingSphere(new Sphere()).applyMatrix4(place) };
}

/** Those of `pieces` that a person `tall` metres high who walks through `places`, on the floor of the scene, walks into, each with the number of the first place where they do. */
export function walkedInto(pieces: readonly Placed[], places: readonly Vector3[], up: Vector3, tall: number): { piece: Placed; near: number }[] {
  const rooms = places.slice(1).map((next, n) => roomFor(places[n]!, next, up, tall));
  return pieces.flatMap((piece) => {
    const { mesh, toMesh, ball } = piece;
    const near = rooms.findIndex((room) => ball.intersectsSphere(room.ball) && treeOf(mesh.geometry).intersectsBox(room.box, toMesh.clone().multiply(room.place)));
    return near >= 0 ? [{ piece, near }] : [];
  });
}
