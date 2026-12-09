import { stageLights } from "@kinemate/design/tokens";
import {
  ACESFilmicToneMapping,
  Box3,
  DirectionalLight,
  HemisphereLight,
  InstancedMesh,
  LoadingManager,
  type Material,
  Matrix4,
  Mesh,
  type Object3D,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  ShadowMaterial,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";

// The look of the first prototype: a soft studio room for reflections, one key light that casts a
// soft shadow on an invisible floor, a cooler fill light from the other side, and a camera that
// looks down at the model from the front right.

/** Where the camera starts, as a direction from the model's centre: front right, a little above. */
const CAMERA_FROM = new Vector3(2250, 1580, 3100).normalize();
const FIELD_OF_VIEW = 35;
/**
 * The model's parts fill this share of the free width or height, whichever binds, when it first
 * shows. The rest is the margin that keeps it clear of the floating cards.
 */
const FILL = 0.88;
/** The lights, with their colours from the design tokens. */
const KEY = { colour: stageLights.key, strength: 1.3, from: new Vector3(1, 2.4, 1.4) };
const FILL_LIGHT = { colour: stageLights.fill, strength: 0.5, from: new Vector3(-1.6, 0.75, -1.1) };
const SKY = { colour: stageLights.sky, ground: stageLights.ground, strength: 0.35 };
/** The shadow shows a little stronger on a dark page, where a light one disappears. */
const SHADOW = { light: 0.28, dark: 0.5 };

/**
 * How far to move the camera across so the corners' picture is centred: the farthest corner on
 * one side of the view looks as far out as the farthest corner on the other. Found by halving,
 * because each corner's place on screen moves steadily as the camera moves.
 */
function middle(points: Corner[], distance: number): number {
  const lopsided = (shift: number) => {
    let [most, least] = [-Infinity, Infinity];
    for (const [across, toward] of points) {
      const seen = (across - shift) / (distance - toward);
      [most, least] = [Math.max(most, seen), Math.min(least, seen)];
    }
    return most + least;
  };
  let [low, high] = [Infinity, -Infinity];
  for (const [across] of points) [low, high] = [Math.min(low, across), Math.max(high, across)];
  for (let step = 0; step < 40; step++) {
    const shift = (low + high) / 2;
    if (lopsided(shift) > 0) low = shift;
    else high = shift;
  }
  return (low + high) / 2;
}

/** A corner seen from the camera's side: how far across the view, and how far toward the camera. */
type Corner = readonly [across: number, toward: number];

/**
 * The corners of every part's own box, each copy of a shared part too, in the scene. They hug the
 * model far closer than one box around it all, which leaves its corners empty on a long machine
 * seen at an angle.
 */
function partCorners(object: Object3D): Vector3[] {
  object.updateWorldMatrix(true, true);
  const corners: Vector3[] = [];
  const place = new Matrix4();
  object.traverse((mesh) => {
    if (!(mesh instanceof Mesh)) return;
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    const { min, max } = mesh.geometry.boundingBox!;
    const copies = mesh instanceof InstancedMesh ? mesh.count : 1;
    for (let copy = 0; copy < copies; copy++) {
      if (mesh instanceof InstancedMesh) mesh.getMatrixAt(copy, place).premultiply(mesh.matrixWorld);
      else place.copy(mesh.matrixWorld);
      for (const x of [min.x, max.x]) for (const y of [min.y, max.y]) for (const z of [min.z, max.z]) corners.push(new Vector3(x, y, z).applyMatrix4(place));
    }
  });
  return corners;
}

export type Stage = { load(src: string): Promise<{ drawings: number }>; setDark(dark: boolean): void; setCovered(left: number): void; dispose(): void };

/**
 * A 3D stage in `container`: a see-through canvas, so the page's own stage shows behind the
 * model. You can turn the model and zoom, never move it or look from below the floor. It draws
 * only while something changes.
 */
export function createStage(container: HTMLElement, dark: boolean): Stage {
  const renderer = new WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.9;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.domElement.style.display = "block";
  container.append(renderer.domElement);

  const scene = new Scene();
  const environment = new PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  scene.environment = environment.fromScene(room, 0.04).texture;
  scene.environmentIntensity = 0.5;
  environment.dispose();
  room.dispose();
  scene.add(new HemisphereLight(SKY.colour, SKY.ground, SKY.strength));
  const key = new DirectionalLight(KEY.colour, KEY.strength);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.radius = 4;
  const fill = new DirectionalLight(FILL_LIGHT.colour, FILL_LIGHT.strength);
  const floorShadow = new ShadowMaterial({ opacity: dark ? SHADOW.dark : SHADOW.light });
  const floor = new Mesh(new PlaneGeometry(1, 1), floorShadow);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(key, key.target, fill, floor);

  const camera = new PerspectiveCamera(FIELD_OF_VIEW, 1, 0.01, 100);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.enablePan = false;
  controls.maxPolarAngle = Math.PI * 0.495;
  /** Once you turn or zoom the model, the camera is yours: only a new model frames it again. */
  let yours = false;
  controls.addEventListener("start", () => (yours = true));

  let model: Object3D | undefined;
  /** Goes up with each load, and when the stage goes, so only the newest load ever shows. */
  let loads = 0;
  let dirty = true;
  let frame = 0;
  const draw = () => {
    frame = requestAnimationFrame(draw);
    if (controls.update() || dirty) {
      renderer.render(scene, camera);
      dirty = false;
    }
  };
  frame = requestAnimationFrame(draw);

  // Pixels on the left that a floating card covers. The model is framed in the rest, by
  // widening the picture on the left, out of sight.
  let covered = 0;
  let open = 1;
  const resize = () => {
    const { clientWidth: width, clientHeight: height } = container;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    const left = covered < width / 2 ? covered : 0;
    camera.aspect = (width + left) / height;
    camera.setViewOffset(width + left, height, 0, 0, width, height);
    open = (width - left) / height;
    camera.updateProjectionMatrix();
    dirty = true;
  };
  const watch = new ResizeObserver(resize);
  watch.observe(container);
  resize();

  /** Puts the lights, the floor and the camera around the model, sized to it. */
  function frameModel(object: Object3D) {
    const box = new Box3().setFromObject(object);
    const centre = box.getCenter(new Vector3());
    const radius = box.getSize(new Vector3()).length() / 2 || 1;
    key.position.copy(centre).addScaledVector(KEY.from, radius);
    key.target.position.copy(centre);
    Object.assign(key.shadow.camera, { left: -radius, right: radius, top: radius, bottom: -radius, near: radius * 0.1, far: radius * 6 });
    key.shadow.camera.updateProjectionMatrix();
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = radius * 0.001;
    fill.position.copy(centre).addScaledVector(FILL_LIGHT.from, radius);
    floor.scale.setScalar(radius * 8);
    floor.position.set(centre.x, box.min.y - radius * 0.001, centre.z);

    camera.near = radius / 200;
    camera.far = radius * 40;
    const { distance, shift } = fit(partCorners(object), centre);
    controls.target.copy(centre).add(shift);
    camera.position.copy(controls.target).addScaledVector(CAMERA_FROM, distance);
    camera.updateProjectionMatrix();
    controls.minDistance = radius * 0.05;
    controls.maxDistance = distance * 4;
    controls.update();
    dirty = true;
  }

  /**
   * Where the camera stands to frame the model's `corners` in the free space: how far back along
   * `CAMERA_FROM`, and how far the point it looks at moves sideways and up from `centre`. Seen in
   * perspective, the model's near end looks bigger than its far end, so looking at its centre
   * would leave the picture lopsided. Moving the camera across, not turning it, centres the
   * picture and keeps the starting angle.
   */
  function fit(corners: Vector3[], centre: Vector3): { distance: number; shift: Vector3 } {
    const back = CAMERA_FROM;
    const right = new Vector3(0, 1, 0).cross(back).normalize();
    const up = back.clone().cross(right);
    const offsets = corners.map((corner) => corner.clone().sub(centre));
    const seen = (axis: Vector3) => offsets.map((offset): Corner => [offset.dot(axis), offset.dot(back)]);
    const tanUp = Math.tan(((FIELD_OF_VIEW / 2) * Math.PI) / 180) * FILL;
    const sides = [
      { points: seen(right), tan: tanUp * open },
      { points: seen(up), tan: tanUp },
    ];
    // Corners a and b both show at distance d, with the camera moved across freely, when
    // (a - b) / tan <= 2d - toward(a) - toward(b), from the edges of the view cone. The worst a
    // and the worst b can be found apart.
    let distance = 0;
    for (const { points, tan } of sides) {
      let [oneWay, otherWay] = [-Infinity, -Infinity];
      for (const [across, toward] of points) [oneWay, otherWay] = [Math.max(oneWay, across / tan + toward), Math.max(otherWay, toward - across / tan)];
      distance = Math.max(distance, (oneWay + otherWay) / 2);
    }
    const [sideways, upward] = sides.map(({ points }) => middle(points, distance));
    return { distance, shift: right.multiplyScalar(sideways).addScaledVector(up, upward) };
  }

  return {
    async load(src) {
      // The model file and the pictures packed inside it load. Anything else it points at, such as
      // a web address in a file a teammate changed, never does: the loader gets an empty picture.
      const inside = new LoadingManager().setURLModifier((url) => (url === src || url.startsWith("blob:") || url.startsWith("data:") ? url : "data:,"));
      const loader = new GLTFLoader(inside).setMeshoptDecoder(MeshoptDecoder);
      const ticket = ++loads;
      const gltf = await loader.loadAsync(src);
      if (ticket !== loads) {
        release(gltf.scene);
        throw new Error("A newer model, or none, took this one's place while it loaded.");
      }
      if (model) {
        scene.remove(model);
        release(model);
      }
      model = gltf.scene;
      // Each mesh, shared or not, is one draw call for the graphics chip.
      let drawings = 0;
      model.traverse((object) => {
        if (object instanceof Mesh) {
          object.castShadow = true;
          object.receiveShadow = true;
          drawings++;
        }
      });
      scene.add(model);
      yours = false;
      frameModel(model);
      return { drawings };
    },
    setCovered(left) {
      covered = left;
      resize();
      if (model && !yours) frameModel(model);
    },
    setDark(next) {
      floorShadow.opacity = next ? SHADOW.dark : SHADOW.light;
      dirty = true;
    },
    dispose() {
      loads++;
      cancelAnimationFrame(frame);
      watch.disconnect();
      controls.dispose();
      release(scene);
      scene.environment?.dispose();
      key.shadow.dispose();
      renderer.dispose();
      // Browsers keep only a few graphics contexts. Hand this one back now, not when it is collected.
      renderer.forceContextLoss();
      renderer.domElement.remove();
    },
  };
}

/** Frees what the meshes in `object` hold on the graphics chip: their triangles, copies and materials. */
function release(object: Object3D) {
  object.traverse((mesh) => {
    if (!(mesh instanceof Mesh)) return;
    mesh.geometry.dispose();
    for (const material of [mesh.material].flat() as Material[]) material.dispose();
    if (mesh instanceof InstancedMesh) mesh.dispose();
  });
}
