import { stageArrow } from "@kinemate/design/tokens";
import type { DrawnBox } from "@kinemate/schema";
import { Color, DoubleSide, Group, type Material, Matrix4, Mesh, MeshBasicMaterial, Shape, ShapeGeometry, Vector3 } from "three";
import { arrowMeshes } from "./move-arrow.ts";

/**
 * A belt's chevrons: its id, the way it carries, its top's height along `up` (both in the drawing's
 * own frame, the height in mm), the box of its parts as drawn, in mm, and its speed in mm/s if it has one.
 */
export type BeltWay = { id: string; way: readonly number[]; up: Vector3; surface: number; box: DrawnBox; speed?: number };

/** A move that goes on now: a key that names it, its path in the drawing's frame in metres (worked out only when it is new), and how thick to draw it. */
export type Going = { key: string; points: () => readonly Vector3[]; thick: number };

/** A chevron's half height, as a part of its belt's width. */
const CHEVRON = 0.3;
/** How far apart chevrons ride, as many times a chevron's half height: as in the product prototype. */
const SPACING = 3.3;
/** How many chevron spacings a second the chevrons of a belt with no speed flow. */
const PACE = 1.5;
/** How much bigger a glow is than what it glows around. */
const GLOW = 1.4;
const IDENTITY = new Matrix4();
/** From mm to metres. */
const MM = new Matrix4().makeScale(1 / 1000, 1 / 1000, 1 / 1000);

/** A chevron that points along +X, lying in the XY plane, one unit high from its middle to each tip. */
function chevron(): ShapeGeometry {
  const shape = new Shape();
  const points = [
    [0, 0],
    [-34, 46],
    [-18, 46],
    [16, 0],
    [-18, -46],
    [-34, -46],
  ].map(([x, y]) => [(x! + 9) / 46, y! / 46] as const);
  shape.moveTo(...points[0]!);
  for (const point of points.slice(1)) shape.lineTo(...point);
  shape.closePath();
  return new ShapeGeometry(shape);
}

/**
 * One belt's chevrons on its top: how long its run is, how far apart they ride and how far they have
 * flowed, in mm, how fast they flow in mm/s, and the group that carries them with what the belt is
 * mounted on.
 */
type Ride = { id: string; chevrons: Group[]; length: number; spacing: number; flowed: number; pace: number; mount: Group };

/**
 * The arrows that show which way things move on a Motion stage: blue chevrons that flow along each
 * belt the way it carries, and an arrow along each long slide or turn while it moves. Both glow: a bigger, fainter
 * copy lies around each. They are drawn from the motion, never by hand, so they follow every change.
 * The chevrons and their glow lie on the belt's top, so what rides on it or stands over it covers them;
 * the moves' arrows are drawn over the machine, as the chosen step's arrow is. Nothing here is lit or casts a shadow.
 */
export function createMotionArrows() {
  const colour = new Color(stageArrow.blue);
  const made = (opacity: number, depthTest: boolean) => new MeshBasicMaterial({ color: colour, transparent: true, opacity, depthTest, depthWrite: false, toneMapped: false, side: DoubleSide });
  const flat = made(stageArrow.core, true);
  const flatHalo = made(stageArrow.halo, true);
  const over = { core: made(stageArrow.core, false), halo: made(stageArrow.halo, false) };
  const shape = chevron();
  const group = new Group();
  group.matrixAutoUpdate = false;
  group.visible = false;
  let rides: Ride[] = [];
  /** The moves' arrows, by their key, each in a group the mount's move carries. */
  let moves = new Map<string, Group>();

  const disposeIn = (holder: Group) =>
    holder.traverse((object) => {
      if (object instanceof Mesh && object.geometry !== shape) object.geometry.dispose();
    });

  /** A chevron with its glow, `size` mm from its middle to each tip, pointing along +X. */
  const chevronOf = (size: number) => {
    const one = new Group();
    const core = new Mesh(shape, flat);
    // The glow lies on the belt as the chevron does: a rail or what the belt carries covers both.
    const halo = new Mesh(shape, flatHalo);
    halo.scale.setScalar(GLOW);
    halo.position.z = -0.01;
    one.add(halo, core);
    one.scale.setScalar(size);
    for (const mesh of [core, halo]) mesh.renderOrder = 2;
    return one;
  };

  /** Puts a belt's chevrons where they ride once it has flowed `ride.flowed` mm: round its run, as a belt goes round. */
  const lay = (ride: Ride) => {
    const loop = ride.chevrons.length * ride.spacing;
    const gap = (ride.length - loop) / 2 + ride.spacing / 2;
    const moved = ((ride.flowed % loop) + loop) % loop;
    ride.chevrons.forEach((one, at) => {
      one.position.x = gap + ((at * ride.spacing + moved) % loop);
    });
  };

  return {
    group,
    /** Lays chevrons on each belt in `belts`, and nothing else, `scale` times the size that fits the belt. */
    setBelts(belts: readonly BeltWay[], scale = 1) {
      // A belt laid again, such as after an edit, flows on from where its chevrons were.
      const flowed = new Map(rides.map((ride) => [ride.id, ride.flowed]));
      for (const ride of rides) {
        group.remove(ride.mount);
        disposeIn(ride.mount);
      }
      rides = belts.flatMap(({ id, way, up, surface, box, speed }) => {
        const along = new Vector3(...way).projectOnPlane(up).normalize();
        if (along.lengthSq() === 0) return [];
        const across = up.clone().cross(along).normalize();
        const [low, high] = box;
        const corners = [0, 1, 2, 3, 4, 5, 6, 7].map((at) => new Vector3(at & 1 ? high[0] : low[0], at & 2 ? high[1] : low[1], at & 4 ? high[2] : low[2]));
        const span = (axis: Vector3) => corners.reduce(([least, most], corner) => [Math.min(least, corner.dot(axis)), Math.max(most, corner.dot(axis))], [Infinity, -Infinity]);
        const [start, end] = span(along);
        const [left, right] = span(across);
        const size = Math.min(CHEVRON * scale * (right - left), (end - start) / 4);
        if (!(size > 0)) return [];
        const spacing = size * SPACING;
        const count = Math.max(1, Math.floor((end - start) / spacing));
        // The belt's own frame, in mm: X along its way, Y across, Z up, from where its run starts, a hair over its top.
        const frame = new Group();
        frame.matrixAutoUpdate = false;
        const origin = along.clone().multiplyScalar(start).addScaledVector(across, (left + right) / 2).addScaledVector(up, surface + size * 0.05);
        frame.matrix.makeBasis(along, across, up).setPosition(origin);
        const chevrons = Array.from({ length: count }, () => chevronOf(size));
        frame.add(...chevrons);
        const mount = new Group();
        mount.matrixAutoUpdate = false;
        mount.matrix.copy(MM);
        mount.add(frame);
        group.add(mount);
        const ride = { id, chevrons, length: end - start, spacing, flowed: flowed.get(id) ?? 0, pace: speed ?? spacing * PACE, mount };
        lay(ride);
        return [ride];
      });
    },
    /** Lets the chevrons of each belt that `runs(id)` flow on for `seconds`, at its speed. Says whether any moved. */
    flow(seconds: number, runs: (id: string) => boolean): boolean {
      let moved = false;
      for (const ride of rides) {
        if (!runs(ride.id)) continue;
        ride.flowed += ride.pace * seconds;
        lay(ride);
        moved = true;
      }
      return moved;
    },
    /** Puts each belt's chevrons on what carries it: `mountOf(id)` is the move of what it is mounted on, in metres in the drawing's frame, if any. */
    mount(mountOf: (id: string) => Matrix4 | undefined) {
      for (const ride of rides) {
        const mount = mountOf(ride.id);
        ride.mount.matrix.copy(MM);
        if (mount) ride.mount.matrix.premultiply(mount);
      }
    },
    /**
     * Draws an arrow along each move in `going`, carried by `mountOf(key)` (the move of what its group
     * is mounted on), and no other. A move already drawn keeps its arrow.
     */
    go(going: readonly Going[], mountOf: (key: string) => Matrix4 | undefined) {
      const next = new Map<string, Group>();
      for (const { key, points, thick } of going) {
        let arrow = moves.get(key);
        if (!arrow) {
          const path = points();
          if (path.length < 2) continue;
          arrow = new Group();
          arrow.matrixAutoUpdate = false;
          const meshes = [...arrowMeshes(path, thick * 2, over.halo, thick), ...arrowMeshes(path, thick, over.core)];
          for (const mesh of meshes) mesh.renderOrder = 10;
          arrow.add(...meshes);
          group.add(arrow);
        }
        arrow.matrix.copy(mountOf(key) ?? IDENTITY);
        next.set(key, arrow);
      }
      for (const [key, arrow] of moves) {
        if (next.has(key)) continue;
        group.remove(arrow);
        disposeIn(arrow);
      }
      moves = next;
    },
    /** Shows the arrows or hides them. */
    setShown(on: boolean) {
      group.visible = on;
    },
    /** Keeps the arrows on the model as the model's frame `world` moves. */
    follow(world: Matrix4) {
      group.matrix.copy(world);
      group.updateMatrixWorld(true);
    },
    dispose() {
      this.setBelts([]);
      this.go([], () => undefined);
      shape.dispose();
      for (const material of [flat, flatHalo, over.core, over.halo] as Material[]) material.dispose();
    },
  };
}

