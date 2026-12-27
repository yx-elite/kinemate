import type { DirectionalLight, HemisphereLight, Mesh, MeshStandardMaterial, Object3D, PerspectiveCamera, PlaneGeometry, Scene, ShadowMaterial, Vector3, WebGLRenderer } from "three";
import type { createFactory } from "../factory/factory.ts";

/**
 * A floor under everything, wider than any hall. The factory at dusk shows it, worn; elsewhere only the guide has it:
 * it gives the machine's feet their shade, and hides the bolts under them in an outline.
 */
export type Ground = Mesh<PlaneGeometry, MeshStandardMaterial>;

/** What a style reads and draws of the stage. It leaves all of it as it was after each picture. */
export type StageParts = {
  renderer: WebGLRenderer;
  scene: Scene;
  camera: PerspectiveCamera;
  /** What the camera looks at. */
  target: Vector3;
  machine: Object3D;
  /** The carried things that fade in or out: solids too, a little see-through. */
  fading: Object3D;
  factory: ReturnType<typeof createFactory>;
  /** The stage's own floors: the round one, and the one that shows only the shadow. */
  disc: Mesh & { material: MeshStandardMaterial };
  shadowFloor: Mesh & { material: ShadowMaterial };
  /** What lies over the machine: marks, glass, arrows, the grid. */
  over: readonly Object3D[];
  key: DirectionalLight;
  sky: HemisphereLight;
  fill: DirectionalLight;
  /** The machine's radius, in metres. */
  radius(): number;
  /** Whether the outline is light lines on a dark ground. */
  dark(): boolean;
};
