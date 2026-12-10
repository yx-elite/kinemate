import { stageLights, stageMark } from "@kinemate/design/tokens";
import { gradedBy, type Level, type Lit, type Quality, type Scene as SceneName } from "@kinemate/schema";
import {
  ACESFilmicToneMapping,
  AgXToneMapping,
  Box3,
  DirectionalLight,
  Group,
  HemisphereLight,
  InstancedMesh,
  LoadingManager,
  type Material,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Raycaster,
  Scene,
  ShadowMaterial,
  SRGBColorSpace,
  type Texture,
  Vector2,
  Vector3,
  WebGLRenderer,
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { createFloorGrid } from "./floor-grid.ts";
import { fit, type Seen, seenFrom } from "./framing.ts";
import { createMarks } from "./marks.ts";
import { kindOf, KINDS } from "./materials.ts";
import { createPace } from "./pace.ts";
import { indexParts, type PartIndex } from "./part-index.ts";
import { pick } from "./picking.ts";
import { scenePhoto } from "./scenes.ts";

// The look of the first prototype: a soft studio room for reflections, one key light that casts a
// soft shadow on an invisible floor, a cooler fill light from the other side, and a camera that
// looks down at the model from the front right.
//
// The scene is the workspace's own frame: Z is up, and lengths are in metres. A module drawn with
// another axis up is turned once, at its root.

/** Up in every workspace. */
const UP = new Vector3(0, 0, 1);
/** The turn that stands a module upright, by the axis its own drawing has up. */
const UPRIGHT: Record<Up, number> = { z: 0, y: Math.PI / 2 };
/** Which axis of a module's own drawing points up. */
export type Up = "y" | "z";

/** Where the camera starts, as a direction from the model's centre: front right, a little above. */
const CAMERA_FROM = new Vector3(2250, -3100, 1580).normalize();
const FIELD_OF_VIEW = 35;
/**
 * The model's parts fill this share of the free width or height, whichever binds, when it first
 * shows. The rest is the margin that keeps it clear of the floating cards.
 */
const FILL = 0.88;
/** How far up and down the model may reach in the view, as the tangent of that angle. */
const VIEW_TAN = Math.tan(((FIELD_OF_VIEW / 2) * Math.PI) / 180) * FILL;
/** A card that leaves less than this many pixels free beside it leaves no room for the model. */
const LEAST_FREE = 200;
/** The fill light, cooler than the sun, with its colour from the design tokens. It stands across from the sun, lower. */
const FILL_LIGHT = { colour: stageLights.fill, height: 0.36 };
const SKY = { colour: stageLights.sky, ground: stageLights.ground, strength: 0.35, alone: 2 };
/** How fast the view follows a card that opens, folds or changes width beside it: it covers most of the way in a fifth of a second. */
const FOLLOW = 14;
/** A slow turn by itself: one full turn takes 90 seconds. OrbitControls counts 1 as a turn in 60 seconds. */
const TURN_SPEED = 60 / 90;
/** The shadow shows a little stronger on a dark page, where a light one disappears. */
const SHADOW = { light: 0.28, dark: 0.5 };
/** How far out of focus the scene shows behind the machine, from 0 (sharp) to 1. Set by eye: the room is still read as a room, and no edge in it is as sharp as the machine's. */
const BACKDROP_BLUR = 0.35;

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

/** How many places around a full turn the model is checked at, to frame it for turning. */
const TURN_STEPS = 24;

/**
 * The corners of `box` at every step of a full turn around the upright line through `centre`, its
 * middle. Half the corners are enough: the other half are the same points, half a turn on.
 */
function sweptCorners(box: Box3, centre: Vector3): Vector3[] {
  const corners: Vector3[] = [];
  for (const x of [box.min.x, box.max.x]) {
    for (const z of [box.min.z, box.max.z]) {
      const fromCentre = new Vector3(x - centre.x, box.max.y - centre.y, z - centre.z);
      for (let step = 0; step < TURN_STEPS; step++) corners.push(fromCentre.clone().applyAxisAngle(UP, (step / TURN_STEPS) * Math.PI * 2).add(centre));
    }
  }
  return corners;
}

/**
 * What the view costs to draw, measured over the last half second. `fps` is how many pictures a
 * second it drew, or null while the model stood still: the view draws only when something changes.
 * `drawings` and `triangles` are what the last picture took, shadows included.
 */
export type Cost = { fps: number | null; drawings: number; triangles: number };

/**
 * How the picture is drawn now: at which level, whether the stage `lowered` it by itself because
 * the picture was slow, and whether it is the `plain` picture of a browser without a graphics chip.
 */
export type Drawn = { level: Level; lowered: boolean; plain: boolean };

/** A press that moves the pointer by more than this many pixels is a drag, not a click. */
const CLICK_WITHIN = 4;

/** How often the cost is reported, in ms. */
const COST_EVERY = 500;

export type Stage = {
  /** Reports the cost twice a second to `listener`, until it is called with nothing. */
  watchCost(listener?: (cost: Cost) => void): void;
  /**
   * Whether the picture is the plain one, for a browser that draws 3D on the processor: no shadow,
   * no smoothing of edges and no reflections of the room. There the page waits for every picture.
   * Shadow and smoothing draw every triangle again, and preparing the reflections alone holds the
   * page for over a second (measured in docs/viewer.md).
   */
  readonly plain: boolean;
  /**
   * Shows the model at `src` in place of the one on the stage. `sameMachine` says it is the same
   * machine in more or less detail: the camera stays where it is.
   */
  load(src: string, sameMachine?: boolean): Promise<{ drawings: number }>;
  setDark(dark: boolean): void;
  /**
   * Lights the machine: the sun, the scene around it, and how bright light becomes screen colours.
   * A scene that is a photo shows once it has loaded. The plain picture has no scene: its sky light
   * stands in.
   */
  setLight(light: Lit): void;
  /**
   * Draws at the quality someone chose: how sharp, how fine the shadow, and whether the shadow
   * falls on the floor. With "automatic" the stage starts at high and steps down to standard, once,
   * when turning the model stays slow. The plain picture has no shadow and never steps down.
   */
  setQuality(quality: Quality): void;
  /**
   * Tells `listener` how the picture is drawn, each time that changes. Until it is called with nothing.
   */
  watchLevel(listener?: (drawn: Drawn) => void): void;
  /**
   * Marks the part at `path` as selected, or a whole sub-assembly, and takes the mark off any
   * other. Null marks nothing. A path the model doesn't have marks nothing either, and is kept:
   * the next model shown may have it.
   */
  setSelected(path: string | null): void;
  /**
   * Tells `listener` each time you click the model without dragging: the path of the part under
   * the pointer, or null for a click beside the machine. Until it is called with nothing.
   */
  watchPick(listener?: (path: string | null) => void): void;
  /**
   * Shows the scene that lights the machine behind it too, out of focus, while `on`. Otherwise the
   * canvas is see-through there. The plain picture has no scene, so it stays see-through.
   */
  setBackdrop(on: boolean): void;
  /** Shows or hides the floor grid under the model. */
  setGrid(on: boolean): void;
  /**
   * Tells `listener` how wide the smallest squares of the floor grid are that you can see, in
   * metres, each time that changes. Null while no grid shows. Until it is called with nothing.
   */
  watchSquare(listener?: (metres: number | null) => void): void;
  /** Says which axis of the model's own drawing is up. The model is stood upright and framed again. */
  setUp(up: Up): void;
  /** Frames the whole model again from the starting side, after you turned, moved or zoomed it. */
  resetView(): void;
  /**
   * Turns the model slowly around its upright axis, by itself, while `on`. Says whether it turns:
   * never for a person who asked for less motion, and never where the browser draws 3D without a
   * graphics chip, because drawing every frame there keeps the whole processor busy.
   */
  setTurning(on: boolean): boolean;
  /**
   * Says how many pixels of the box's left and right sides lie under cards. The model is framed in
   * the free part between them, and glides there when a card changes. Once you moved the camera
   * yourself it stays put, until `resetView`.
   */
  setCovered(left: number, right?: number): void;
  dispose(): void;
};

/**
 * A 3D stage in `container`: a see-through canvas, so the page's own stage shows behind the
 * model. You can turn the model, move it and zoom, never look from below the floor. It draws
 * only while something changes.
 */
export function createStage(container: HTMLElement, dark: boolean): Stage {
  const plain = withoutChip();
  const dress = dressFor(plain);
  const renderer = new WebGLRenderer({ antialias: !plain, alpha: true });
  /** The screen's own pixels for each CSS pixel, never more than 2: a phone with 3 would draw twice as much for little. */
  const screenPixels = Math.min(devicePixelRatio, 2);
  renderer.setPixelRatio(screenPixels);
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.shadowMap.enabled = !plain;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.domElement.style.display = "block";
  container.append(renderer.domElement);

  const scene = new Scene();
  // Every scene is made with Y up, like every glTF scene.
  scene.environmentRotation.x = UPRIGHT.y;
  scene.backgroundRotation.x = UPRIGHT.y;
  // Out of focus, so the room stays a room and never fights the machine.
  scene.backgroundBlurriness = BACKDROP_BLUR;
  /** Turns a scene into the blurred picture that lights the machine. None in the plain picture. */
  const blur = plain ? undefined : new PMREMGenerator(renderer);
  /** The scenes made so far, by name. */
  const scenes = new Map<SceneName, Texture>();
  /** The scene that should show: one that is still loading shows only if it is still wanted then. */
  let wanted: SceneName | undefined;
  /** Whether the scene shows behind the machine too. */
  let backdrop = false;
  /** Where the sun stands, as a direction from the model's centre. */
  const sunFrom = new Vector3(1, -1.4, 2.4).normalize();
  /** Where the fill light stands: across from the sun, low. */
  const fillFrom = new Vector3();
  // With no room to reflect, the sky gives the light the room would have.
  const sky = new HemisphereLight(SKY.colour, SKY.ground, plain ? SKY.alone : SKY.strength);
  sky.position.copy(UP);
  /** Holds the model, turned so that its own up axis is the workspace's. */
  const upright = new Group();
  scene.add(sky, upright);
  const key = new DirectionalLight(stageLights.key);
  key.castShadow = !plain;
  key.shadow.radius = 4;
  const fill = new DirectionalLight(FILL_LIGHT.colour);
  const floorShadow = new ShadowMaterial({ opacity: dark ? SHADOW.dark : SHADOW.light });
  const floor = new Mesh(new PlaneGeometry(1, 1), floorShadow);
  floor.receiveShadow = true;
  const grid = createFloorGrid(dark);
  let gridOn = false;
  let tellSquare: ((metres: number | null) => void) | undefined;
  /** The square size last told, so it is told only when it changes. */
  let square: number | null = null;
  const marks = createMarks(dark ? stageMark.dark : stageMark.light);
  scene.add(key, key.target, fill, floor, grid.mesh, marks.group);

  const camera = new PerspectiveCamera(FIELD_OF_VIEW, 1, 0.01, 100);
  // Before the controls are made: they turn the camera around whatever is up at that moment.
  camera.up.copy(UP);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = Math.PI * 0.495;
  controls.autoRotateSpeed = TURN_SPEED;
  /** Once you turn, move or zoom the model, the camera is yours: only a new model or `resetView` frames it again. */
  let yours = false;
  controls.addEventListener("start", () => (yours = true));

  /** Once the model has turned by itself, it is framed to fit from every side, so no turn cuts it off. */
  let roomToTurn = false;

  let model: Object3D | undefined;
  /** Which pieces of the model belong to which part. */
  let parts: PartIndex | undefined;
  let selected: string | null = null;
  /** Draws the mark on the selected part of the model as it stands now. */
  const mark = () => {
    model?.updateWorldMatrix(true, true);
    marks.show(parts && selected !== null ? parts.piecesOf(selected) : []);
    dirty = true;
  };
  let tellPick: ((path: string | null) => void) | undefined;
  /** Where the pointer went down, and whether it has left that spot since, to tell a click from a drag. */
  let pressed: { x: number; y: number; dragged: boolean } | undefined;
  const farFrom = (from: { x: number; y: number }, event: PointerEvent) => Math.hypot(event.clientX - from.x, event.clientY - from.y) > CLICK_WITHIN;
  const raycaster = new Raycaster();
  renderer.domElement.addEventListener("pointerdown", (event) => (pressed = event.button === 0 && event.isPrimary ? { x: event.clientX, y: event.clientY, dragged: false } : undefined));
  // A drag that ends where it began is still a drag.
  renderer.domElement.addEventListener("pointermove", (event) => {
    if (pressed && farFrom(pressed, event)) pressed.dragged = true;
  });
  renderer.domElement.addEventListener("pointerup", (event) => {
    const from = pressed;
    pressed = undefined;
    if (!from || !tellPick || !model || !parts || from.dragged || farFrom(from, event)) return;
    const box = renderer.domElement.getBoundingClientRect();
    raycaster.setFromCamera(new Vector2(((event.clientX - box.left) / box.width) * 2 - 1, 1 - ((event.clientY - box.top) / box.height) * 2), camera);
    tellPick(pick(model, parts, raycaster) ?? null);
  });
  /** The model's box and what the camera sees of its parts from the starting side, found once per model: framing it again costs little. */
  let shape: { box: Box3; fromStart: Seen } | undefined;
  /** Pixels of the box's left and right sides under cards: what was asked for, and what the view shows now. */
  let covered = { left: 0, right: 0 };
  let shown = { left: 0, right: 0 };
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const canTurn = !still && !plain;
  /** Until the stage goes. */
  let live = true;
  /** Goes up with each load, and when the stage goes, so only the newest load ever shows. */
  let loads = 0;
  let dirty = true;
  // The controls say when they moved the camera. They also move it between two frames, such as on
  // a scroll that zooms, which the draw loop would never see.
  controls.addEventListener("change", () => (dirty = true));
  let frame = 0;
  let before = performance.now();
  let tellCost: ((cost: Cost) => void) | undefined;
  let quality: Quality = {};
  /** The picture stayed slow at high, so "automatic" now draws at standard. */
  let lowered = false;
  const pace = createPace();
  /** How many models are loading: the page is busy then, which says nothing about the picture. */
  let loading = 0;
  let tellLevel: ((drawn: Drawn) => void) | undefined;
  /** Draws at the chosen quality. */
  const grade = () => {
    const graded = gradedBy(quality, lowered);
    renderer.setPixelRatio(screenPixels * graded.sharpness);
    if (key.shadow.mapSize.x !== graded.shadowDetail) {
      key.shadow.mapSize.set(graded.shadowDetail, graded.shadowDetail);
      // The shadow's picture is made at one size: a new size needs a new one.
      key.shadow.map?.dispose();
      key.shadow.map = null;
    }
    floor.visible = graded.floorShadow;
    tellLevel?.({ level: graded.level, lowered, plain });
    dirty = true;
  };
  /** Since the last report: when it was, how many frames the browser offered, and how many were drawn. */
  let counted = { since: before, offered: 0, drawn: 0 };
  /** The model moved in most of the frames, so their rate is the rate it was drawn at. */
  const reportCost = (now: number) => {
    const { since, offered, drawn } = counted;
    if (now - since < COST_EVERY) return;
    const { calls, triangles } = renderer.info.render;
    const fps = drawn * 2 > offered ? Math.round((offered * 1000) / (now - since)) : null;
    tellCost?.({ fps, drawings: calls, triangles });
    counted = { since: now, offered: 0, drawn: 0 };
    if (plain || lowered || loading || !model || gradedBy(quality).preset !== "automatic") pace.again();
    else if (pace.saw(fps)) {
      lowered = true;
      grade();
    }
  };
  const draw = (now: number) => {
    frame = requestAnimationFrame(draw);
    // The seconds since the last frame, so the slow turn takes as long on every screen. A tab that
    // was hidden for a while comes back with one small turn, not a jump. The glide beside a card
    // takes the real time, so it ends on time on a slow computer too.
    const seconds = (now - before) / 1000;
    before = now;
    follow(seconds);
    controls.update(Math.min(seconds, 0.1));
    counted.offered++;
    if (dirty) {
      zoomGrid();
      renderer.render(scene, camera);
      dirty = false;
      counted.drawn++;
    }
    reportCost(now);
  };
  frame = requestAnimationFrame(draw);

  /** Picks the grid's squares for how close the camera is, and says so when their size changes. */
  function zoomGrid() {
    grid.mesh.visible = gridOn && shape !== undefined;
    const height = container.clientHeight;
    const seen = grid.mesh.visible && height ? grid.zoom((2 * camera.position.distanceTo(controls.target) * Math.tan(((FIELD_OF_VIEW / 2) * Math.PI) / 180)) / height) : null;
    if (seen === square) return;
    square = seen;
    tellSquare?.(seen);
  }

  /** How wide the box is for its height. */
  let open = 1;
  const resize = () => {
    const { clientWidth: width, clientHeight: height } = container;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    look();
    refit();
  };

  /** A card that leaves no room beside it lies over the model: the whole box counts as free. */
  const besideCards = () => (container.clientWidth - covered.left - covered.right >= LEAST_FREE ? covered : { left: 0, right: 0 });

  /**
   * Points the camera's picture at the free part of the box, between the cards: the camera sees a
   * frame that is wider than the box by both cards, and the box shows the part of it that starts
   * one right card in. So the middle of the view is the middle of the free part, and a model turns
   * around that point.
   */
  function look() {
    const { clientWidth: width, clientHeight: height } = container;
    if (!width || !height) return;
    const { left, right } = shown;
    camera.aspect = (width + left + right) / height;
    camera.setViewOffset(width + left + right, height, right, 0, width, height);
    open = (width - left - right) / height;
    camera.updateProjectionMatrix();
    dirty = true;
  }

  /** A free part that changed shape needs a new fit. A model that turns by itself keeps the side it shows, and a camera that is yours stays put. */
  function refit() {
    if (shape && !yours) frameModel(roomToTurn ? camera.position.clone().sub(controls.target).normalize() : CAMERA_FROM);
  }

  /** Moves the view a step toward the free part, unless the camera is yours. */
  function follow(seconds: number) {
    const wanted = besideCards();
    if (yours || (shown.left === wanted.left && shown.right === wanted.right)) return;
    const jump = still || !shape;
    const toward = (now: number, goal: number) => {
      const next = now + (goal - now) * (1 - Math.exp(-seconds * FOLLOW));
      return jump || Math.abs(goal - next) < 0.5 ? goal : next;
    };
    shown = { left: toward(shown.left, wanted.left), right: toward(shown.right, wanted.right) };
    look();
    refit();
  }

  const watch = new ResizeObserver(resize);
  watch.observe(container);
  resize();

  /** Stands the sun and the fill light around the model, sized to it. */
  function placeLights() {
    const { box } = shape!;
    const centre = box.getCenter(new Vector3());
    const radius = box.getSize(new Vector3()).length() / 2 || 1;
    key.position.copy(centre).addScaledVector(sunFrom, radius * 3);
    key.target.position.copy(centre);
    Object.assign(key.shadow.camera, { left: -radius, right: radius, top: radius, bottom: -radius, near: radius * 0.1, far: radius * 6 });
    key.shadow.camera.updateProjectionMatrix();
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = radius * 0.001;
    fill.position.copy(centre).addScaledVector(fillFrom, radius * 2);
  }

  /**
   * Puts the lights, the floor and the camera around the model, sized to it. The camera looks from
   * `from`: always the starting side, until the model has turned by itself.
   */
  function frameModel(from = CAMERA_FROM) {
    const { box, fromStart } = shape!;
    const centre = box.getCenter(new Vector3());
    const radius = box.getSize(new Vector3()).length() / 2 || 1;
    placeLights();
    floor.scale.setScalar(radius * 8);
    floor.position.set(centre.x, centre.y, box.min.z - radius * 0.001);
    // Just above the shadow's plane, so the lines show on the shadow too.
    grid.place(centre, box.min.z - radius * 0.0005, radius);

    const { distance, shift } = fit(roomToTurn ? seenFrom(sweptCorners(box, centre), centre, from) : fromStart, VIEW_TAN * open, VIEW_TAN);
    controls.target.copy(centre).add(shift);
    camera.position.copy(controls.target).addScaledVector(from, distance);
    controls.minDistance = radius * 0.05;
    controls.maxDistance = distance * 4;
    // The view reaches behind the model and its floor from as far out as you can zoom. In a thin
    // strip beside a card the camera stands far back, so a fixed reach would cut the model off.
    camera.near = radius / 200;
    camera.far = Math.max(radius * 40, controls.maxDistance + radius * 4);
    camera.updateProjectionMatrix();
    controls.update();
    dirty = true;
  }

  /** Shows scene `name` once it is made, if it is still the one wanted. */
  async function showScene(name: SceneName) {
    wanted = name;
    if (!blur) return;
    if (!scenes.has(name)) {
      let made: Texture;
      if (name === "studio") {
        const room = new RoomEnvironment();
        made = blur.fromScene(room, 0.04).texture;
        room.dispose();
      } else {
        const photo = await scenePhoto(name);
        // The stage went, or the same scene was made twice at once.
        if (!live || scenes.has(name)) return photo.dispose();
        made = blur.fromEquirectangular(photo).texture;
        photo.dispose();
      }
      scenes.set(name, made);
    }
    if (wanted !== name) return;
    scene.environment = scenes.get(name)!;
    back();
  }

  /** Puts the scene behind the machine, or nothing. */
  function back() {
    scene.background = backdrop ? scene.environment : null;
    dirty = true;
  }

  /** Measures the model as it stands now. */
  function measure() {
    if (!model) return;
    const box = new Box3().setFromObject(model);
    shape = { box, fromStart: seenFrom(partCorners(model), box.getCenter(new Vector3()), CAMERA_FROM) };
  }

  /** Frames the whole model from the starting side, in the free part of the box as it is now. */
  function aim() {
    yours = false;
    // A drag coasts on for a moment after you let go. With easing off the controls finish it at
    // once, so it can't move the view that is framed next.
    controls.enableDamping = false;
    controls.update();
    controls.enableDamping = true;
    shown = { ...besideCards() };
    look();
    if (shape) frameModel();
  }

/** Puts the model at `src` on the stage. */
async function show(src: string, sameMachine: boolean) {
    // The model file and the pictures packed inside it load. Anything else it points at, such as
    // a web address in a file a teammate changed, never does: the loader gets an empty picture.
    const inside = new LoadingManager().setURLModifier((url) => (url === src || url.startsWith("blob:") || url.startsWith("data:") ? url : "data:,"));
    const loader = new GLTFLoader(inside).setMeshoptDecoder(MeshoptDecoder);
    const ticket = ++loads;
    const newest = (made: Object3D) => {
      if (ticket === loads) return;
      release(made);
      throw new Error("A newer model, or none, took this one's place while it loaded.");
    };
    const { scene: made } = await loader.loadAsync(src);
    newest(made);
    // Each mesh, shared or not, is one draw call for the graphics chip.
    let drawings = 0;
    made.traverse((object) => {
      if (object instanceof Mesh) {
        object.castShadow = true;
        object.receiveShadow = true;
        drawings++;
        for (const material of [object.material].flat()) if (material instanceof MeshStandardMaterial) dress(material);
      }
    });
    // The graphics chip builds the model's shaders beside the page, so the page never stops for
    // them. Drawing the model before they are built would make the page wait.
    await renderer.compileAsync(made, camera, scene);
    newest(made);
    const old = model;
    if (old) {
      upright.remove(old);
      release(old);
    }
    model = made;
    upright.add(model);
    parts = indexParts(model);
    mark();
    measure();
    if (old && sameMachine) {
      refit();
      dirty = true;
    } else aim();
    return { drawings };
  }

  return {
    plain,
    load(src, sameMachine = false) {
      loading++;
      // A moment after the model shows, the page is quiet again.
      return show(src, sameMachine).finally(() => setTimeout(() => loading--, 1000));
    },
    watchCost(listener) {
      tellCost = listener;
      counted = { since: performance.now(), offered: 0, drawn: 0 };
    },
    resetView: aim,
    setTurning(on) {
      controls.autoRotate = on && canTurn;
      if (controls.autoRotate && !roomToTurn) {
        roomToTurn = true;
        if (shape && !yours) frameModel();
      }
      return controls.autoRotate;
    },
    setCovered(left, right = 0) {
      covered = { left: Math.max(0, left), right: Math.max(0, right) };
      dirty = true;
    },
    setUp(up) {
      if (upright.rotation.x === UPRIGHT[up]) return;
      upright.rotation.x = UPRIGHT[up];
      mark();
      measure();
      aim();
    },
    setLight(light) {
      const around = (light.sunDirection * Math.PI) / 180;
      const up = (light.sunHeight * Math.PI) / 180;
      sunFrom.set(Math.cos(around) * Math.cos(up), Math.sin(around) * Math.cos(up), Math.sin(up));
      fillFrom.set(-sunFrom.x, -sunFrom.y, FILL_LIGHT.height).normalize();
      key.color.set(light.sunColour);
      key.intensity = light.sunStrength;
      key.shadow.radius = light.shadowSoftness;
      fill.intensity = light.fill;
      scene.environmentIntensity = light.reflections;
      renderer.toneMapping = light.tone === "natural" ? AgXToneMapping : ACESFilmicToneMapping;
      renderer.toneMappingExposure = light.brightness;
      void showScene(light.scene).catch(() => undefined);
      if (shape) placeLights();
      dirty = true;
    },
    setSelected(path) {
      if (path === selected) return;
      selected = path;
      mark();
    },
    watchPick(listener) {
      tellPick = listener;
    },
    setBackdrop(on) {
      backdrop = on;
      back();
    },
    setDark(next) {
      marks.setColour(next ? stageMark.dark : stageMark.light);
      floorShadow.opacity = next ? SHADOW.dark : SHADOW.light;
      grid.setDark(next);
      dirty = true;
    },
    setQuality(next) {
      // A new choice gets a new try at high.
      if (gradedBy(next).preset !== gradedBy(quality).preset) lowered = false;
      quality = next;
      grade();
    },
    watchLevel(listener) {
      tellLevel = listener;
      listener?.({ level: gradedBy(quality, lowered).level, lowered, plain });
    },
    setGrid(on) {
      gridOn = on;
      dirty = true;
    },
    watchSquare(listener) {
      tellSquare = listener;
      listener?.(square);
    },
    dispose() {
      live = false;
      loads++;
      cancelAnimationFrame(frame);
      watch.disconnect();
      controls.dispose();
      release(scene);
      for (const made of scenes.values()) made.dispose();
      blur?.dispose();
      key.shadow.dispose();
      marks.dispose();
      grid.dispose();
      renderer.dispose();
      // Browsers keep only a few graphics contexts. Hand this one back now, not when it is collected.
      renderer.forceContextLoss();
      renderer.domElement.remove();
    },
  };
}

/** Software drawers that stand in when there is no graphics chip, such as in a virtual machine or over remote desktop. */
const NO_CHIP = /swiftshader|llvmpipe|softpipe|software|basic render/i;

/**
 * Gives a material the look its colour stands for: a grey becomes bare metal, a colour paint. The
 * plain picture keeps paint for all: with no scene to reflect, metal would show black.
 */
function dressFor(plain: boolean) {
  return (material: MeshStandardMaterial) => {
    const { r, g, b } = material.color.clone().convertLinearToSRGB();
    const { metal, rough } = KINDS[plain ? "paint" : kindOf(r, g, b)];
    material.metalness = metal;
    material.roughness = rough;
  };
}

/** The answer of `withoutChip`, asked once a page. */
let noChip: boolean | undefined;

/**
 * Whether the browser draws 3D on the processor, because it has no graphics chip to use. Asked on a
 * canvas of its own, before the stage's: a canvas can only be told to skip smoothing when it is made.
 */
function withoutChip(): boolean {
  if (noChip !== undefined) return noChip;
  const canvas = document.createElement("canvas");
  const gl = canvas.getContext("webgl2") ?? canvas.getContext("webgl");
  if (!gl) return false;
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  noChip = NO_CHIP.test(`${gl.getParameter(gl.RENDERER)} ${info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : ""}`);
  // Browsers keep only a few graphics contexts. Hand this one back now.
  gl.getExtension("WEBGL_lose_context")?.loseContext();
  return noChip;
}

/**
 * Without a graphics chip, the full model takes the far one's place only up to this many triangles.
 * Measured in docs/viewer.md: there a plain picture of 242,000 triangles turns at about 20 a second.
 */
export const MOST_WITHOUT_CHIP = 250_000;

/** Frees what the meshes in `object` hold on the graphics chip: their triangles, copies and materials. */
function release(object: Object3D) {
  object.traverse((mesh) => {
    if (!(mesh instanceof Mesh)) return;
    mesh.geometry.dispose();
    for (const material of [mesh.material].flat() as Material[]) material.dispose();
    if (mesh instanceof InstancedMesh) mesh.dispose();
  });
}
