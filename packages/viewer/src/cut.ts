import { stageCut } from "@kinemate/design/tokens";
import type { SectionCut } from "@kinemate/schema";
import { Color, Group, type Matrix4, Mesh, MeshBasicMaterial, Plane, type Ray, type Raycaster, Vector3 } from "three";
import { arrowMeshes } from "./move-arrow.ts";

/** How long each half of the handle is, as a part of the camera's distance to it: it keeps one size on screen. */
const REACH = 0.07;
/** How thick the handle is, as a part of its length. */
const THICK = 0.06;
/** A clicked face whose normal leans less than this from an axis of the drawing cuts square to that axis: 5 degrees, as a cosine. */
const SQUARE = Math.cos((5 * Math.PI) / 180);
/** A cut stands on a tenth of a millimetre, in metres. */
const STEP = 1e-4;
/**
 * How far past the cut a point is still kept, in metres: half its step. A face you cut along lies on
 * the cut, and the model file stores its points a few hundredths of a millimetre off, so without
 * this the face would flicker, half cut away.
 */
export const KEEP = STEP / 2;

const round = (metres: number) => Math.round(metres / STEP) * STEP;

/** `normal` one unit long, or the axis of the drawing it lies along when it leans less than `SQUARE` from it. */
function squared(normal: Vector3): Vector3 {
  const axis = [0, 1, 2].reduce((best, at) => (Math.abs(normal.getComponent(at)) > Math.abs(normal.getComponent(best)) ? at : best), 0);
  if (Math.abs(normal.getComponent(axis)) < SQUARE) return normal;
  return new Vector3().setComponent(axis, Math.sign(normal.getComponent(axis)));
}

/** The cut through `point`, square to `normal`, both in the machine's own frame: it cuts away what lies on the side `normal` points to. */
function cutAt(point: Vector3, normal: Vector3): SectionCut {
  const unit = squared(normal.clone().normalize());
  return { normal: unit.toArray(), at: round(point.dot(unit)) };
}

/**
 * The cut along a face you clicked, at `point` with `normal`, both in the scene: it keeps the part the
 * face is on and cuts away what stands in front of it. `machine` places the machine's own frame in
 * the scene. A face that leans less than 5 degrees from an axis of the drawing cuts square to it.
 */
export function cutAlong(point: Vector3, normal: Vector3, machine: Matrix4): SectionCut {
  const back = machine.clone().invert();
  return cutAt(point.clone().applyMatrix4(back), normal.clone().transformDirection(back));
}

/** The cut through `middle`, square to the side `from` that a view looks from, both in the machine's own frame: what stands between that side and the middle is cut away. */
export const cutFacing = (middle: Vector3, from: readonly [number, number, number]): SectionCut => cutAt(middle, new Vector3(...from));

/** `cut` turned to keep the other side: the same plane, facing the other way. `0 - x`, so a 0 stays 0, never -0. */
export const flipped = ({ normal: [x, y, z], at }: SectionCut): SectionCut => ({ normal: [0 - x, 0 - y, 0 - z], at: 0 - at });

/** Whether two cuts are the same plane facing the same way. */
export const sameCut = (a: SectionCut | null, b: SectionCut | null) => a === b || (a !== null && b !== null && a.at === b.at && a.normal.every((part, at) => part === b.normal[at]));

/**
 * A cut through the machine: the plane every part's material is clipped by (`planes`, empty while
 * there is no cut), and the handle you drag it by, which shows only while it is `grip`ped. The
 * handle is a double arrow on the plane, square to it, at the point of the plane nearest the
 * machine's middle. It is drawn over the machine and keeps one size on screen. Nothing here is lit
 * or casts a shadow.
 */
export function createCut() {
  const plane = new Plane();
  /** The planes the materials are clipped by: given to every material once, and filled or emptied here. */
  const planes: Plane[] = [];
  const material = new MeshBasicMaterial({ color: new Color(stageCut.handle.light), depthTest: false, depthWrite: false, toneMapped: false });
  const handle = new Group();
  handle.visible = false;
  const up = new Vector3(0, 0, 1);
  const meshes = [...arrowMeshes([new Vector3(), up], THICK, material), ...arrowMeshes([new Vector3(), up.clone().negate()], THICK, material)];
  for (const mesh of meshes) mesh.renderOrder = 12;
  handle.add(...meshes);
  let cut: SectionCut | null = null;
  /** Whether the handle shows while there is a cut: only while the page lets you set it. */
  let gripped = false;
  /** The cut's normal in the scene. */
  const normal = new Vector3();

  return {
    handle,
    planes,
    /** The cut that shows, or null. */
    get cut() {
      return cut;
    },
    /** Cuts the machine at `next`, or takes the cut away for null. */
    show(next: SectionCut | null) {
      cut = next;
      planes.length = 0;
      if (next) planes.push(plane);
      handle.visible = next !== null && gripped;
    },
    /** Shows the handle while there is a cut, or hides it. */
    grip(on: boolean) {
      gripped = on;
      handle.visible = cut !== null && on;
    },
    /**
     * Puts the plane in the scene for a machine placed by `frame`, and the handle on it nearest the
     * machine's middle, `middle`, in the scene.
     */
    place(frame: Matrix4, middle: Vector3) {
      if (!cut) return;
      normal.set(...cut.normal).transformDirection(frame);
      const point = new Vector3(...cut.normal).multiplyScalar(cut.at).applyMatrix4(frame);
      plane.setFromNormalAndCoplanarPoint(normal, point).negate();
      plane.projectPoint(middle, handle.position);
      plane.constant += KEEP;
      handle.quaternion.setFromUnitVectors(up, normal);
    },
    /** Keeps the handle one size on screen for a camera at `eye`. */
    size(eye: Vector3) {
      handle.scale.setScalar(Math.max(eye.distanceTo(handle.position) * REACH, 1e-6));
    },
    /** Whether `raycaster` points at the handle. */
    handleAt: (raycaster: Raycaster) => handle.visible && raycaster.intersectObjects(meshes, false).length > 0,
    /**
     * How far along the cut's normal, in metres, the point nearest `ray` of the line through `from`
     * stands from `from`: where a drag along it has got to. Null when the ray runs along the line.
     */
    along(ray: Ray, from: Vector3): number | null {
      const across = ray.origin.clone().sub(from);
      const lean = normal.dot(ray.direction);
      const square = 1 - lean * lean;
      if (square < 1e-6) return null;
      return (normal.dot(across) - lean * ray.direction.dot(across)) / square;
    },
    /** `cut` moved `by` metres along its normal, rounded to a tenth of a millimetre. */
    moved: (from: SectionCut, by: number): SectionCut => ({ ...from, at: round(from.at + by) }),
    setDark(dark: boolean) {
      material.color.set(dark ? stageCut.handle.dark : stageCut.handle.light);
    },
    dispose() {
      for (const mesh of meshes) mesh.geometry.dispose();
      material.dispose();
    },
  };
}
