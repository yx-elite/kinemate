import {
  ACESFilmicToneMapping,
  Box3,
  DirectionalLight,
  HemisphereLight,
  type Material,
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
/** The model fills this share of the window when it first shows. */
const FILL = 0.92;
/** Neutral white lights, and a cool grey from below, so the model's own colours stay true. */
const KEY = { colour: 0xffffff, strength: 1.3, from: new Vector3(1, 2.4, 1.4) };
const FILL_LIGHT = { colour: 0xe4ebf5, strength: 0.5, from: new Vector3(-1.6, 0.75, -1.1) };
const SKY = { colour: 0xffffff, ground: 0x9aa0a6, strength: 0.35 };
/** The shadow shows a little stronger on a dark page, where a light one disappears. */
const SHADOW = { light: 0.28, dark: 0.5 };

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
  scene.environment = environment.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.5;
  environment.dispose();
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

  let model: Object3D | undefined;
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
    const distance = fitDistance(box, centre);
    camera.position.copy(centre).addScaledVector(CAMERA_FROM, distance);
    camera.updateProjectionMatrix();
    controls.target.copy(centre);
    controls.minDistance = radius * 0.05;
    controls.maxDistance = distance * 4;
    controls.update();
    dirty = true;
  }

  /** How far the camera must stand back for every corner of `box` to show, with a margin. */
  function fitDistance(box: Box3, centre: Vector3): number {
    const back = CAMERA_FROM;
    const right = new Vector3(0, 1, 0).cross(back).normalize();
    const up = back.clone().cross(right);
    const tanUp = Math.tan(((FIELD_OF_VIEW / 2) * Math.PI) / 180) * FILL;
    const tanSide = tanUp * open;
    let distance = 0;
    for (const x of [box.min.x, box.max.x])
      for (const y of [box.min.y, box.max.y])
        for (const z of [box.min.z, box.max.z]) {
          const corner = new Vector3(x, y, z).sub(centre);
          const toward = corner.dot(back);
          distance = Math.max(distance, toward + Math.abs(corner.dot(right)) / tanSide, toward + Math.abs(corner.dot(up)) / tanUp);
        }
    return distance;
  }

  return {
    async load(src) {
      const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
      const gltf = await loader.loadAsync(src);
      if (model) scene.remove(model);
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
      frameModel(model);
      return { drawings };
    },
    setCovered(left) {
      covered = left;
      resize();
      if (model) frameModel(model);
    },
    setDark(next) {
      floorShadow.opacity = next ? SHADOW.dark : SHADOW.light;
      dirty = true;
    },
    dispose() {
      cancelAnimationFrame(frame);
      watch.disconnect();
      controls.dispose();
      scene.traverse((object) => {
        if (object instanceof Mesh) {
          object.geometry.dispose();
          for (const material of [object.material].flat() as Material[]) material.dispose();
        }
      });
      scene.environment?.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
