import type { Group as MovingGroup } from "@kinemate/schema";
import { stageMark } from "@kinemate/design/tokens";
import { CatmullRomCurve3, Color, ConeGeometry, Group, type Material, type Matrix4, Mesh, MeshBasicMaterial, Quaternion, TubeGeometry, Vector3 } from "three";

/** A chosen step's move: its group, where it goes from and to, in mm or degrees from its start, and when the step starts, in seconds. */
export type MoveArrow = { group: string; from: number; to: number; at: number };

/** How thick the arrow is, as a part of the camera's distance to it when it shows. */
export const THICK = 0.003;
/** Its head's length and width, as many times its thickness. */
const HEAD = { long: 6, wide: 2.6 };
/** The shortest arrow, as many times its thickness, so a short stroke still shows its way. */
const SHORTEST = 10;
const ALONG = new Vector3(0, 1, 0);

/**
 * The path of a move in the drawing's frame, in metres: a slide's straight line from where its
 * middle stands before the move to where it stands after, or a turn's arc about its axis, through
 * its middle. `middle` is the group's middle as drawn, in mm. `mount` is the move of the group it
 * is mounted on, in the drawing's frame in metres, which carries the whole path along. Empty for a
 * move that goes nowhere.
 */
export function movePath(group: MovingGroup, middle: Vector3, from: number, to: number, mount?: Matrix4): Vector3[] {
  const path = ownPath(group, middle, from, to);
  return mount ? path.map((point) => point.applyMatrix4(mount)) : path;
}

/** How far a move carries its group's middle, in mm: along a slide, or round the arc of a turn. */
export function travelOf(group: MovingGroup, middle: Vector3, from: number, to: number): number {
  if (group.kind === "carried") return 0;
  if (group.kind === "slide") return Math.abs(to - from);
  const axis = new Vector3(...group.axis).normalize();
  const arm = middle.clone().sub(new Vector3(...group.origin));
  const reach = arm.sub(axis.multiplyScalar(arm.dot(axis))).length();
  return ((Math.abs(to - from) * Math.PI) / 180) * reach;
}

/** A move's path as `movePath` gives it, for a group that is mounted on nothing. */
function ownPath(group: MovingGroup, middle: Vector3, from: number, to: number): Vector3[] {
  if (group.kind === "carried" || from === to) return [];
  const axis = new Vector3(...group.axis).normalize();
  if (group.kind === "slide") return [from, to].map((at) => middle.clone().addScaledVector(axis, at - group.modelledAt).divideScalar(1000));
  const origin = new Vector3(...group.origin);
  // The middle's place round the axis, through its own height on it.
  const arm = middle.clone().sub(origin);
  const onAxis = axis.clone().multiplyScalar(arm.dot(axis));
  if (arm.clone().sub(onAxis).length() < 1e-6) return [];
  const turned = (angle: number) =>
    arm
      .clone()
      .applyAxisAngle(axis, ((angle - group.modelledAt) * Math.PI) / 180)
      .add(origin)
      .divideScalar(1000);
  const count = Math.max(2, Math.ceil(Math.abs(to - from) / 5) + 1);
  return Array.from({ length: count }, (_, at) => turned(from + ((to - from) * at) / (count - 1)));
}

/**
 * An arrow along `points`, `thick` thick, in `material`: a tube with a cone at its end. A short
 * stroke still shows its way: its arrow grows forward from where it starts, to the shortest length
 * an arrow `sized` thick has. A glow round an arrow passes the arrow's own thickness as `sized`, so
 * both end at the same tip. Its meshes share the material, and their geometry is theirs to dispose of.
 */
export function arrowMeshes(points: readonly Vector3[], thick: number, material: Material, sized = thick): Mesh[] {
  const path = [...points];
  const end = path.at(-1)!;
  const way = end.clone().sub(path.at(-2)!).normalize();
  const length = path.reduce((sum, point, at) => (at === 0 ? 0 : sum + point.distanceTo(path[at - 1])), 0);
  const shortest = SHORTEST * sized;
  if (length < shortest) path[path.length - 1] = path[0].clone().addScaledVector(way, shortest);
  const tip = path.at(-1)!;
  const head = Math.min(HEAD.long * thick, Math.max(length, shortest) / 2);
  const base = tip.clone().addScaledVector(way, -head);
  const shaft = path.length === 2 ? [path[0], base] : [...path.slice(0, -1), base];
  const cone = new Mesh(new ConeGeometry(HEAD.wide * thick, head, 20), material);
  cone.position.copy(tip).addScaledVector(way, -head / 2);
  cone.quaternion.copy(new Quaternion().setFromUnitVectors(ALONG, way));
  return [new Mesh(new TubeGeometry(new CatmullRomCurve3(shaft), Math.max(1, shaft.length * 2), thick, 10), material), cone];
}

/**
 * The arrow on the chosen step's group: which way it moves and how far, along the path the move
 * takes. See-through lime like the other marks, drawn over the machine so parts never hide it. It
 * is not lit and casts no shadow, and it is made again only when the step or the camera's distance
 * at that moment changes.
 */
export function createMoveArrow() {
  const material = new MeshBasicMaterial({ color: new Color(stageMark.lime), transparent: true, opacity: 0.8, depthTest: false, depthWrite: false, toneMapped: false });
  const group = new Group();
  group.visible = false;
  group.renderOrder = 11;
  group.matrixAutoUpdate = false;
  let meshes: Mesh[] = [];
  const clear = () => {
    for (const mesh of meshes) {
      group.remove(mesh);
      mesh.geometry.dispose();
    }
    meshes = [];
  };
  return {
    group,
    /** Draws the arrow along `points` (metres, the drawing's frame) in the model's frame `world`, as thick as suits a camera at `eye`. */
    show(points: readonly Vector3[], world: Matrix4, eye: Vector3) {
      clear();
      if (points.length < 2) return void (group.visible = false);
      group.matrix.copy(world);
      group.updateMatrixWorld(true);
      meshes = arrowMeshes(points, eye.distanceTo(points.at(-1)!.clone().applyMatrix4(world)) * THICK, material);
      for (const mesh of meshes) {
        mesh.renderOrder = 11;
        group.add(mesh);
      }
      group.visible = true;
    },
    hide() {
      clear();
      group.visible = false;
    },
    /** Keeps the arrow on the model as the model's frame `world` moves, such as when it is stood up again. */
    follow(world: Matrix4) {
      if (!group.visible || group.matrix.equals(world)) return false;
      group.matrix.copy(world);
      group.updateMatrixWorld(true);
      return true;
    },
    dispose() {
      clear();
      material.dispose();
    },
  };
}
