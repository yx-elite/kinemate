import { stageMark } from "@kinemate/design/tokens";
import { CircleGeometry, Color, ConeGeometry, CylinderGeometry, Group, Mesh, MeshBasicMaterial, Quaternion, RingGeometry, Vector3 } from "three";

/** How long a pick's pulse plays, in milliseconds. */
const PULSE = 320;
/** How much wider the marker grows while it pulses. */
const PULSE_GROWS = 0.7;
/** How wide the disc is, as a part of the camera's distance to it: it keeps one size on screen. */
const ACROSS = 0.012;
/** How far the disc stands off the face, as a part of its size, so it never sinks into it. */
const OFF = 0.02;

const FACING = new Vector3(0, 0, 1);

/**
 * The marker that shows, while you pick a face, the face under the pointer before you click: a
 * see-through disc lying on it and a short arrow out of it, the way it faces. Lime on a face that
 * can be picked, grey on one that can't. It keeps one size on screen, and a pick makes it pulse once.
 * It is not lit and casts no shadow, so moving it never draws the shadows again.
 */
export function createFaceMarker() {
  const lime = new Color(stageMark.lime);
  const unfit = new Color(stageMark.unfit);
  const look = (opacity: number) => new MeshBasicMaterial({ color: lime.clone(), transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const fill = look(0.32);
  const line = look(0.95);
  const materials = [fill, line];
  const shapes = [new CircleGeometry(1, 48), new RingGeometry(0.88, 1, 48), new CylinderGeometry(0.05, 0.05, 1.3, 12).rotateX(Math.PI / 2).translate(0, 0, 0.65), new ConeGeometry(0.17, 0.42, 16).rotateX(Math.PI / 2).translate(0, 0, 1.5)];
  const group = new Group();
  group.visible = false;
  group.renderOrder = 10;
  group.add(new Mesh(shapes[0], fill), ...shapes.slice(1).map((shape) => new Mesh(shape, line)));
  const at = new Vector3();
  const turn = new Quaternion();
  let pulse: number | undefined;
  /** How the marker shows at rest: its opacities, before a pulse fades them. */
  const rest = materials.map((material) => material.opacity);

  return {
    group,
    get shown() {
      return group.visible;
    },
    get pulsing() {
      return group.visible && pulse !== undefined;
    },
    /** Lays the marker on the face at `point` that faces `normal`, lime when it `fits`. A pulse that plays ends. */
    show(point: Vector3, normal: Vector3, fits: boolean) {
      pulse = undefined;
      materials.forEach((material, index) => {
        material.color.copy(fits ? lime : unfit);
        material.opacity = rest[index];
      });
      at.copy(point);
      group.quaternion.copy(turn.setFromUnitVectors(FACING, normal));
      group.visible = true;
    },
    hide() {
      pulse = undefined;
      group.visible = false;
    },
    /** Keeps the marker one size on screen for a camera at `eye`, and moves its pulse on. Says whether it still pulses. */
    step(eye: Vector3, now: number): boolean {
      if (!group.visible) return false;
      const size = eye.distanceTo(at) * ACROSS;
      const played = pulse === undefined ? 0 : Math.min(1, (now - pulse) / PULSE);
      group.scale.setScalar(size * (1 + PULSE_GROWS * played));
      group.position.copy(at).addScaledVector(FACING.clone().applyQuaternion(group.quaternion), size * OFF);
      if (pulse === undefined) return false;
      materials.forEach((material, index) => (material.opacity = rest[index] * (1 - played)));
      // Once more when it ends, for the picture without it.
      if (played >= 1) this.hide();
      return true;
    },
    /** Starts the one pulse of a pick, from `now`. */
    pulse(now: number) {
      if (group.visible) pulse = now;
    },
    dispose() {
      for (const shape of shapes) shape.dispose();
      for (const material of materials) material.dispose();
    },
  };
}
