import type { DrawnBox, PlayedGroup as MovingGroup } from "@kinemate/schema";
import { stageMark } from "@kinemate/design/tokens";
import { CatmullRomCurve3, Color, ConeGeometry, Group, type Material, type Matrix4, Mesh, MeshBasicMaterial, Quaternion, TubeGeometry, Vector3 } from "three";

/** A chosen step's move: its group, where it goes from and to, in mm or degrees from its start, and when the step starts, in seconds. */
export type MoveArrow = { group: string; from: number; to: number; at: number };

/** How thick the arrow is, as a part of the camera's distance to it when it shows. */
const THICK = 0.003;
/** The thickest an arrow gets, as a part of the size of what moves: its head and glow stay smaller than a small part. */
const FITS = 0.04;
/** The thinnest a small part's arrow gets, as a part of the thickness that suits the camera, so it can still be seen. */
const THINNEST = 0.4;
/** Its head's length and width, as many times its thickness. */
const HEAD = { long: 6, wide: 2.6 };
/** The shortest arrow, as many times its thickness, so a short stroke still shows its way. */
const SHORTEST = 10;
const ALONG = new Vector3(0, 1, 0);

/**
 * The path of a move in the drawing's frame, in metres: a slide's straight line from where its
 * middle stands before the move to where it stands after, or a turn's arc about its axis, through
 * its middle. A turn about its own middle or close to it, such as an index table's, goes round
 * `around` mm from its axis instead, such as at the edge of its parts. `middle` is the group's middle as drawn, in
 * mm. `mount` is the move of the group it is mounted on, in the drawing's frame in metres, which
 * carries the whole path along. Empty for a move that goes nowhere.
 */
export function movePath(group: MovingGroup, middle: Vector3, from: number, to: number, mount?: Matrix4, around = 0): Vector3[] {
  const path = ownPath(group, middle, from, to, around);
  return mount ? path.map((point) => point.applyMatrix4(mount)) : path;
}

/** How far a move carries its group's middle, in mm: along a slide, or round the arc of a turn, `around` mm out for a turn about its own middle or close to it. */
export function travelOf(group: MovingGroup, middle: Vector3, from: number, to: number, around = 0): number {
  if (group.kind === "carried") return 0;
  if (group.kind === "slide") return Math.abs(to - from);
  return ((Math.abs(to - from) * Math.PI) / 180) * armOf(group, middle, around).out.length();
}

/**
 * Where a turn's `middle` stands from its axis, in mm: how far along the axis from its origin
 * (`along`), and how far out from it (`out`). A middle nearer to the axis than half of `around`, as
 * of a lever held near its middle, stands `around` mm out instead: its ends go round far further out
 * than its middle. One on the axis goes out the way the drawing's X, or Y for a turn about X, goes
 * square to the axis.
 */
function armOf(group: Extract<MovingGroup, { kind: "turn" }>, middle: Vector3, around: number) {
  const axis = new Vector3(...group.axis).normalize();
  const arm = middle.clone().sub(new Vector3(...group.origin));
  const along = axis.clone().multiplyScalar(arm.dot(axis));
  const out = arm.sub(along);
  // A middle closer than 1 mm counts as on the axis, as a pivot rounded to 0.1 mm leaves it.
  if (out.length() >= 1) return { along, out: out.length() < around / 2 ? out.setLength(around) : out };
  const square = new Vector3(Math.abs(axis.x) > 0.9 ? 0 : 1, Math.abs(axis.x) > 0.9 ? 1 : 0, 0);
  return { along, out: square.sub(axis.clone().multiplyScalar(square.dot(axis))).setLength(around) };
}

/**
 * How far out a turn about its own middle goes round, in mm: half its group's `box` across the axis,
 * corner to corner, so the arrow goes round just outside its parts. 0 for a slide.
 */
export function aroundOf(group: MovingGroup, box: DrawnBox | undefined): number {
  if (!box || group.kind !== "turn") return 0;
  const axis = new Vector3(...group.axis).normalize().toArray();
  return Math.sqrt(box[1].reduce((sum, high, side) => sum + (high - box[0][side]!) ** 2 * (1 - axis[side]! ** 2), 0)) / 2;
}

/**
 * How thick a move's arrow is, in metres, seen from `distance` metres: as suits the camera, but no
 * thicker than fits what moves, so a small part is not hidden under it, and never too thin to see.
 * What moves is as big as its group's `box`, corner to corner, and a turn no bigger than the circle
 * its arrow goes round.
 */
export function thickOf(group: MovingGroup, middle: Vector3, box: DrawnBox | undefined, distance: number): number {
  const suits = distance * THICK;
  if (!box) return suits;
  const whole = new Vector3(...box[0]).distanceTo(new Vector3(...box[1]));
  const size = group.kind === "turn" ? Math.min(whole, 2 * armOf(group, middle, aroundOf(group, box)).out.length()) : whole;
  return Math.min(suits, Math.max((size / 1000) * FITS, suits * THINNEST));
}

/** A move's path as `movePath` gives it, for a group that is mounted on nothing. */
function ownPath(group: MovingGroup, middle: Vector3, from: number, to: number, around: number): Vector3[] {
  if (group.kind === "carried" || from === to) return [];
  const axis = new Vector3(...group.axis).normalize();
  if (group.kind === "slide") return [from, to].map((at) => middle.clone().addScaledVector(axis, at - group.modelledAt).divideScalar(1000));
  const origin = new Vector3(...group.origin);
  // The middle's place round the axis, through its own height on it.
  const { along, out } = armOf(group, middle, around);
  if (out.length() < 1e-6) return [];
  const turned = (angle: number) =>
    out
      .clone()
      .applyAxisAngle(axis, ((angle - group.modelledAt) * Math.PI) / 180)
      .add(along)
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
    /** Draws the arrow along `points` (metres, the drawing's frame) in the model's frame `world`, as thick as `thick` says for how far, in metres, a camera at `eye` stands from its tip. */
    show(points: readonly Vector3[], world: Matrix4, eye: Vector3, thick: (distance: number) => number) {
      clear();
      if (points.length < 2) return void (group.visible = false);
      group.matrix.copy(world);
      group.updateMatrixWorld(true);
      meshes = arrowMeshes(points, thick(eye.distanceTo(points.at(-1)!.clone().applyMatrix4(world))), material);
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
