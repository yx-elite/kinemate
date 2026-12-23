import { Box3, DoubleSide, Frustum, Matrix4, type PerspectiveCamera, Ray, Raycaster, Vector2, Vector3 } from "three";
import { fliesPast } from "./fly-past.ts";
import { type Placed, treeOf } from "./placed.ts";

/** How many rays look at the part of the picture that what is looked at fills, across and down: a few to choose a side, and many to find each thin post in the way from there. */
const FEW = { across: 9, down: 5 };
const MANY = { across: 60, down: 8 };
/** How far out from the middle of the picture the rays go, where 1 is its edge. */
const EDGE = 0.95;
/** How far on the way to what is looked at a part still stands in front of it, as a share. Past that it is right at it, as the housing round a rod or a panel before it. */
const IN_FRONT = 0.8;
/** All the way to what is looked at, but a hair: a part that only touches it is never in the way. */
const RIGHT_AT = 0.999;
/** The most of what a camera looks at that parts in front of it may cover, for it to be in sight. */
const COVERED_MOST = 0.2;
/** How much of it parts that touch it cover, for it to be closed in. */
const CLOSED_IN = 0.7;
/** How far from what is looked at a part still touches it, in metres. */
const TOUCH = 0.02;

/** A part of a camera's picture, from -1 to 1 across and up. */
type Part = { low: Vector2; high: Vector2 };
const WHOLE: Part = { low: new Vector2(-1, -1), high: new Vector2(1, 1) };

/** Those of `pieces` that may be in the picture of `camera`, or in `part` of it. */
function inPicture(camera: PerspectiveCamera, pieces: readonly Placed[], { low, high }: Part = WHOLE): Placed[] {
  // Stretched, so that the part fills the whole picture. One that is a line has a little width.
  const [wide, tall] = [Math.max(high.x - low.x, 1e-6), Math.max(high.y - low.y, 1e-6)];
  const stretch = new Matrix4().makeScale(2 / wide, 2 / tall, 1).multiply(new Matrix4().makeTranslation(-(low.x + high.x) / 2, -(low.y + high.y) / 2, 0));
  const picture = new Frustum().setFromProjectionMatrix(stretch.multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse));
  return pieces.filter(({ ball }) => picture.intersectsSphere(ball));
}

/** How far along `ray` the piece is met first, no farther than `far`, or nothing when it isn't. */
function metAt({ mesh, toMesh, ball }: Placed, ray: Ray, far: number): number | undefined {
  // Most pieces are nowhere near the ray, or stand behind what it looks at: their ball rules them out.
  const along = ray.direction.dot(ball.center) - ray.direction.dot(ray.origin);
  if (along - ball.radius > far || !ray.intersectsSphere(ball)) return undefined;
  const start = ray.origin.clone().applyMatrix4(toMesh);
  const way = ray.at(far, new Vector3()).applyMatrix4(toMesh).sub(start);
  const length = way.length();
  const hit = treeOf(mesh.geometry).raycastFirst(new Ray(start, way.divideScalar(length)), DoubleSide, 0, length);
  return hit ? (hit.distance / length) * far : undefined;
}

/** The part of the picture `pieces` fill, from -1 to 1 across and up, no farther out than `EDGE`. */
function placeInPicture(pieces: readonly Placed[], camera: PerspectiveCamera): Part {
  const [low, high] = [new Vector2(EDGE, EDGE), new Vector2(-EDGE, -EDGE)];
  const corner = new Vector3();
  for (const { mesh, toScene } of pieces) {
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    const { min, max } = mesh.geometry.boundingBox!;
    for (let at = 0; at < 8; at++) {
      corner.set(at & 1 ? min.x : max.x, at & 2 ? min.y : max.y, at & 4 ? min.z : max.z).applyMatrix4(toScene);
      // A corner behind the camera has no place in the picture: what it belongs to may fill all of it.
      if (corner.clone().applyMatrix4(camera.matrixWorldInverse).z >= 0) return { low: new Vector2(-EDGE, -EDGE), high: new Vector2(EDGE, EDGE) };
      corner.project(camera);
      low.min(new Vector2(corner.x, corner.y));
      high.max(new Vector2(corner.x, corner.y));
    }
  }
  return { low: low.clampScalar(-EDGE, EDGE), high: high.clampScalar(-EDGE, EDGE) };
}

/** A ray from the camera to what is looked at, and how far away it gets there. */
type Sight = { ray: Ray; far: number };
/** Whether `sight` meets `piece` before `share` of its way. */
const before = ({ ray, far }: Sight, piece: Placed, share: number) => metAt(piece, ray, far * share) !== undefined;

/**
 * The rays from `camera` that meet one of `looked`, spread over the part of the picture those fill, and
 * those of `others` that may stand in their way: the ones in that part. The camera's places must be up to date.
 */
function sightsOf(camera: PerspectiveCamera, { looked, others }: Pick<LookedAt, "looked" | "others">, rays: typeof FEW): { sights: Sight[]; near: Placed[] } {
  const own = inPicture(camera, looked);
  const part = placeInPicture(own, camera);
  const { low, high } = part;
  const sights: Sight[] = [];
  const eyes = new Raycaster();
  for (let across = 0; across < rays.across; across++) {
    for (let down = 0; down < rays.down; down++) {
      eyes.setFromCamera(new Vector2(low.x + ((high.x - low.x) * (across + 0.5)) / rays.across, low.y + ((high.y - low.y) * (down + 0.5)) / rays.down), camera);
      const ray = eyes.ray.clone();
      const far = own.reduce((nearest, piece) => metAt(piece, ray, nearest) ?? nearest, camera.far);
      if (far < camera.far) sights.push({ ray, far });
    }
  }
  return { sights, near: sights.length > 0 ? inPicture(camera, others, part) : [] };
}

/** The share of `sights` that meet one of `pieces` before `share` of their way, from 0 to 1. */
const covered = (sights: readonly Sight[], pieces: readonly Placed[], share: number) => sights.filter((sight) => pieces.some((piece) => before(sight, piece, share))).length / (sights.length || 1);

/** The box round a piece, in the scene. */
function boxOf({ mesh, toScene }: Placed): Box3 {
  if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
  return mesh.geometry.boundingBox!.clone().applyMatrix4(toScene);
}

/** A camera of a tour, with its places up to date, and the point it looks at. */
export type Lens = { camera: PerspectiveCamera; target: Vector3 };
/** What a camera looks at, what else there is, and what of that moves in the cycle. `open` when parts that touch it are its own, as a belt's frame is. */
export type LookedAt = { looked: readonly Placed[]; others: readonly Placed[]; moves: (piece: Placed) => boolean; open: boolean };

const mean = (shares: readonly number[]) => shares.reduce((sum, share) => sum + share, 0) / (shares.length || 1);

/**
 * The first of `ways`, by its number, whose every camera has what it looks at in sight: hardly anything
 * stands in front of it, and no part sweeps across the picture. Else the one where the least does.
 */
export function clearestWay(ways: readonly (readonly Lens[])[], { looked, others }: Pick<LookedAt, "looked" | "others">): number {
  let best = { way: 0, share: Number.POSITIVE_INFINITY };
  for (const [way, lenses] of ways.entries()) {
    const places = lenses.map(({ camera, target }) => ({ position: camera.position, target }));
    const sweeps = lenses[0] !== undefined && fliesPast(others, places, lenses[0].camera.up);
    const shares = lenses.map(({ camera }) => {
      const { sights, near } = sightsOf(camera, { looked, others }, FEW);
      return covered(sights, near, IN_FRONT);
    });
    if (!sweeps && shares.every((share) => share <= COVERED_MOST)) return way;
    // A part that sweeps across the picture is worse than one that covers some of it.
    const share = mean(shares) + (sweeps ? 1 : 0);
    if (share < best.share) best = { way, share };
  }
  return best.way;
}

/**
 * The pieces `lenses` look through, those most in the way first: what stands in front of what they
 * look at, such as a fence. A part that touches it, such as the housing round a rod, is one only when
 * those close it in. Nothing that moves is ever one.
 */
export function inTheWayOf(lenses: readonly Lens[], { looked, others, moves, open }: LookedAt): Placed[] {
  const still = others.filter((piece) => !moves(piece));
  const seen = lenses.map(({ camera }) => sightsOf(camera, { looked, others: still }, MANY));
  /** How many sights each piece is in the way of, and whether it is well in front in one. */
  const found = new Map<Placed, { meets: number; front: boolean }>();
  for (const { sights, near } of seen) {
    for (const piece of near) {
      const met = sights.filter((sight) => before(sight, piece, RIGHT_AT));
      if (met.length === 0) continue;
      const { meets, front } = found.get(piece) ?? { meets: 0, front: false };
      found.set(piece, { meets: meets + met.length, front: front || met.some((sight) => before(sight, piece, IN_FRONT)) });
    }
  }
  const own = looked.map((piece) => boxOf(piece).expandByScalar(TOUCH));
  const touching = new Set([...found].flatMap(([piece, { front }]) => (!front && own.some((box) => box.intersectsBox(boxOf(piece))) ? [piece] : [])));
  const closedIn = !open && mean(seen.map(({ sights, near }) => covered(sights, near.filter((piece) => touching.has(piece)), RIGHT_AT))) > CLOSED_IN;
  return [...found]
    .filter(([piece]) => closedIn || !touching.has(piece))
    .sort(([, a], [, b]) => b.meets - a.meets)
    .map(([piece]) => piece);
}
