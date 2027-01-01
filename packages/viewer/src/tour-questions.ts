import { inside } from "@kinemate/schema";
import { Box3, type PerspectiveCamera, Vector3 } from "three";
import type { CameraPose } from "./camera-pose.ts";
import { clearestWay, inTheWayOf } from "./cover.ts";
import { fliesPast } from "./fly-past.ts";
import { type PartIndex, type Piece, pieceKey } from "./part-index.ts";
import type { Placed } from "./placed.ts";
import { MOST_SEE_THROUGH } from "./see-through.ts";
import { walkedInto } from "./walked-into.ts";

/** How wide the box is round the point a view looks at, in metres, for what is in the way of it when it looks at no parts. */
const LOOKED_AT = 0.05;
/** How big a sub-assembly may be, in metres, for a walker to walk into it as one thing: a gate, a stand or a cabinet, and not a whole line. */
const THING = 3;

/** What the showcase tour asks about the machine before it picks a camera. No answer changes anything on screen. */
export type TourQuestions = {
  /**
   * The parts in the way of each of `views`, all together, at most 40: from where its
   * `pose` stands, with the cycle at `at` seconds, every part between the camera and the parts at
   * `paths`, or what the pose looks at when none of them shows. Never those parts, a marked one, or a
   * hidden one. Nothing changes on screen.
   */
  inTheWayOf(views: readonly { pose: CameraPose; at: number; paths: readonly string[] }[]): string[];
  /**
   * Whether a camera that goes through `poses`, with the cycle at `at` seconds, flies past a part so
   * close that it sweeps across the picture, or goes through one. Hidden parts never count. Nothing
   * changes on screen.
   */
  fliesPast(poses: readonly CameraPose[], at: number): boolean;
  /**
   * What a person `tall` metres high walks into who goes through `places` on the floor, in metres in the
   * machine's own frame, with the cycle at `at` seconds: each with the number of the first place where they
   * do. A thing is a whole sub-assembly of up to 3 metres, such as a gate, and else the part itself. One
   * that holds a part of `apart` is no thing: its parts count one by one. What they would step over
   * never counts, nor does a hidden part. Nothing changes on screen.
   */
  walksInto(places: readonly (readonly number[])[], tall: number, at: number, apart?: readonly string[]): { path: string; near: number }[];
  /**
   * The first of `ways`, by its number, whose camera has the parts at `paths` in sight, with the cycle at
   * `at` seconds: hardly anything stands in front of them in any of its poses, and no part sweeps across
   * the picture. Else the one where the least does. `glass` are the parts that still stand in front of
   * them there, such as a fence, at most 40, and those that touch them too when they close them in, as a
   * housing does, unless `open`: a belt's own frame always does. Never a part at `moving`, or inside one.
   * Hidden parts are never in the way. Nothing changes on screen.
   */
  clearWay(ways: readonly (readonly CameraPose[])[], at: number, looked: { paths: readonly string[]; open: boolean }, moving: readonly string[]): { way: number; glass: string[] };
};

/** What the answers need of the stage. */
type Asked = {
  /** The parts of the machine on the stage, or nothing while there is none. */
  partsNow(): PartIndex | undefined;
  /** Every piece that shows, where it stands now. */
  standing(): Placed[];
  /** Runs `run` with the cycle at `seconds` and every part solid, then puts all back as it was. */
  solidAt<T>(seconds: number, run: () => T): T;
  /** Gives every shape its search tree, for rays. */
  buildTrees(): void;
  /** The parts in the way, seen from `from`, of the parts at `paths`, or of the box `around` when none of them shows. */
  blocking(from: Vector3, paths: readonly string[], around: Box3): string[];
  /** Where a camera of `pose` stands in the scene, and what it looks at. */
  inSight(pose: CameraPose): { position: Vector3; target: Vector3 };
  /** `points`, in metres in the machine's own frame, in the scene. */
  inScene(points: readonly (readonly number[])[]): Vector3[];
  /** The longest side of what shows of the part at `path`, in metres. */
  sizeOf(path: string): number;
  camera: PerspectiveCamera;
  /** How wide the whole box is for its height. */
  aspect(): number;
};

const keysOf = (parts: PartIndex, paths: readonly string[]) => new Set(paths.flatMap((path) => parts.piecesOf(path)).map(pieceKey));

export function createTourQuestions({ partsNow, standing, solidAt, buildTrees, blocking, inSight, inScene, sizeOf, camera, aspect }: Asked): TourQuestions {
  /**
   * What the part at `path` belongs to, as you would name it: the biggest sub-assembly round it of up to `THING`
   * metres that holds none of `apart`, or the part itself. `known` keeps which are such things.
   */
  function thingOf(path: string, apart: readonly string[], known: Map<string, boolean>): string {
    const names = path.split("/");
    for (let depth = 2; depth < names.length; depth++) {
      const whole = names.slice(0, depth).join("/");
      if (!known.has(whole)) known.set(whole, !apart.some((one) => inside(one, whole)) && sizeOf(whole) <= THING);
      if (known.get(whole)) return whole;
    }
    return path;
  }

  return {
    inTheWayOf(views) {
      if (!partsNow()) return [];
      buildTrees();
      const found = new Set<string>();
      for (const view of views) {
        solidAt(view.at, () => {
          const { position, target } = inSight(view.pose);
          for (const path of blocking(position, view.paths, new Box3().setFromCenterAndSize(target, new Vector3().setScalar(LOOKED_AT)))) found.add(path);
        });
      }
      return [...found].slice(0, MOST_SEE_THROUGH);
    },
    fliesPast(poses, at) {
      if (!partsNow()) return false;
      return solidAt(at, () => {
        const places = poses.map((pose) => inSight(pose));
        return fliesPast(standing(), places, camera.up);
      });
    },
    walksInto(places, tall, at, apart = []) {
      const parts = partsNow();
      if (!parts) return [];
      return solidAt(at, () => {
        const way = inScene(places);
        const known = new Map<string, boolean>();
        const met = new Map<string, number>();
        for (const { piece, near } of walkedInto(standing(), way, camera.up, tall)) {
          const path = parts.pathOf(piece);
          if (path === undefined) continue;
          const thing = thingOf(path, apart, known);
          met.set(thing, Math.min(near, met.get(thing) ?? near));
        }
        return [...met].map(([path, near]) => ({ path, near })).sort((a, b) => a.near - b.near);
      });
    },
    clearWay(ways, at, { paths, open }, moving) {
      const parts = partsNow();
      if (!parts) return { way: 0, glass: [] };
      const [own, goes] = [keysOf(parts, paths), keysOf(parts, moving)];
      return solidAt(at, () => {
        const pieces = standing();
        const lenses = ways.map((poses) =>
          poses.map((pose) => {
            const { position, target } = inSight(pose);
            const lens = camera.clone();
            // The tour fills the whole box, also while a card lies over a part of it now.
            lens.aspect = aspect();
            lens.clearViewOffset();
            lens.position.copy(position);
            lens.lookAt(target);
            lens.updateMatrixWorld();
            return { camera: lens, target };
          }),
        );
        const seen = {
          looked: pieces.filter((piece) => own.has(pieceKey(piece))),
          others: pieces.filter((piece) => !own.has(pieceKey(piece))),
          moves: (piece: Piece) => goes.has(pieceKey(piece)),
          open,
        };
        const way = clearestWay(lenses, seen);
        const glass = new Set(inTheWayOf(lenses[way] ?? [], seen).flatMap((piece) => parts.pathOf(piece) ?? []));
        return { way, glass: [...glass].slice(0, MOST_SEE_THROUGH) };
      });
    },
  };
}
