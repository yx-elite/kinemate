import { stageLights } from "@kinemate/design/tokens";
import { litBy, type Materials, type PartChanges, type Placement } from "@kinemate/schema";
import { type Move, undo } from "@kinemate/schema/moves";
import {
  ACESFilmicToneMapping,
  Box3,
  DirectionalLight,
  Group,
  HemisphereLight,
  type InstancedMesh,
  Matrix4,
  PCFShadowMap,
  PerspectiveCamera,
  PMREMGenerator,
  Raycaster,
  Scene,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { type CompareMeasure, createMeasures } from "./compare-measure.ts";
import { changesOf, colourChanges, type CompareKind, type ComparePlace, type CompareSide, createClay, GHOST_ORDER, isPane, piecesAt, type RevisionParts, takeApart, throughAll } from "./compare-parts.ts";
import { clearestWay } from "./cover.ts";
import { createFarShapes, standingOf } from "./far-shapes.ts";
import { createFloorGrid, createShadowFloor } from "./floor-grid.ts";
import { fit, seenFrom } from "./framing.ts";
import { loadModel } from "./load-model.ts";
import { createEase, sharpnessOf } from "./pace.ts";
import type { PartIndex, Piece } from "./part-index.ts";
import { pick } from "./picking.ts";
import { type Frame, toward, viewOffset } from "./picture-frame.ts";
import { createLabels, createPins, PIN_HEIGHT, type Taken } from "./pins.ts";
import { type Placed, placedIn } from "./placed.ts";
import { turnOf } from "./placement.ts";
import { softenShadows } from "./soft-shadow.ts";
import { directionOf, easeInOut, newAxes, turnToward, type ViewSide } from "./views.ts";

/** How the two revisions show: one on top of the other, split by a line you drag, or in two views. */
export type CompareMode = "overlay" | "slider" | "side";
/** Where a revision's two model files are: the whole one, and the light one that shows first. */
export type CompareFiles = { full: string; far: string };
/** A numbered pin on a question's parts, and a name tag on a change's. A `spare` tag stands in for the dimension, and shows only while that can't. */
export type ComparePin = ComparePlace & { n: number; lit?: boolean };
export type CompareTag = ComparePlace & { text: string; spare?: boolean };
/** How many pixels of the view's sides lie under cards and bars. */
export type CompareCover = { left: number; right: number; top: number; bottom: number };

const FIELD_OF_VIEW = 35;
const HALF_VIEW_TAN = Math.tan(((FIELD_OF_VIEW / 2) * Math.PI) / 180);
/** Where the camera starts, as a direction from the machine's centre: front right and well above, so a change behind another part shows too. */
const START = new Vector3(2600, -2600, 2400).normalize();
const UP = new Vector3(0, 0, 1);
/** Just above the floor: how far down you can turn the camera. */
const LOWEST = Math.PI * 0.495;
/** How much of the free part the whole machine fills, and how much less of it a change you chose does, so you see what is round it. */
const FILL = 0.92;
const ROOM_ROUND = 2.1;
/** The least a chosen change is framed as, as a share of the machine's size: a screw keeps the machine round it in the picture. */
const LEAST_FRAMED = 0.04;
/** The camera glides to a change in this long, and to a view, in seconds. */
const GLIDE = { change: 0.8, view: 0.45 };
/** The sides a change may be looked at from, by how far round from where the camera stands and how high, in degrees. */
const ROUND = [0, 40, -40, 80, -80, 125, -125, 180];
const HEIGHTS = [24, 42, 8, 62];
/** How much further away your own view is looked at from while it has half the width. */
const HALF_AS_WIDE = 1.6;
/** How long after the last movement the picture is drawn sharp again, in milliseconds. */
const REST_MS = 180;
/** How far under the machine its floor and its grid lie, as a share of its size: they never flicker against its feet. */
const UNDER = { grid: 0.0005, shadow: 0.001 };
const SHADOW = { light: 0.24, dark: 0.5, detail: 2048 };
/** A press that moves the pointer by more than this many pixels is a drag, not a click. */
const CLICK_WITHIN = 4;
const SIDES = ["before", "after"] as const;
/** One of something for each revision. */
const forEach = <T>(make: (side: CompareSide) => T): Record<CompareSide, T> => ({ before: make("before"), after: make("after") });

/** One picture in the view: the part of the view it fills, which revision it shows (both on top of each other for `null`), and the camera that looks. */
type Pane = { side: CompareSide | null; left: number; width: number; camera: PerspectiveCamera; picture: Frame };
type Spot = { target: Vector3; position: Vector3 };
/** What one revision has on the stage. */
type Revision = { made: RevisionParts; kinds: ReadonlyMap<string, CompareKind> };

/**
 * Two revisions of one machine in a 3D view, on one graphics context. Both stand in the older file's own
 * frame: when the whole machine went somewhere else in its new file, it still lies on top of itself. What
 * is the same in both is drawn from the newer file for both sides, so only the changed parts are there
 * twice. Nothing moves by itself, so a picture is drawn only when the camera or a choice changed.
 *
 * It throws when the browser can't draw 3D.
 */
export function createCompareStage(container: HTMLElement, startsDark: boolean) {
  const renderer = new WebGLRenderer({ antialias: true, alpha: true, stencil: true });
  const screenPixels = Math.min(devicePixelRatio, 2);
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  softenShadows();
  renderer.shadowMap.autoUpdate = false;
  renderer.autoClear = false;
  renderer.domElement.style.display = "block";
  container.append(renderer.domElement);

  const light = litBy();
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = light.brightness;
  const scene = new Scene();
  scene.environmentRotation.x = Math.PI / 2;
  scene.environmentIntensity = light.reflections;
  const blur = new PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  scene.environment = blur.fromScene(room, 0.04).texture;
  room.dispose();
  blur.dispose();
  const sky = new HemisphereLight(stageLights.sky, stageLights.ground, 0.45);
  sky.position.copy(UP);
  const fill = new DirectionalLight(stageLights.fill, light.fill);
  /** One sun for each revision, with a shadow of its own: only the one whose picture is drawn shines. */
  const suns = forEach(() => {
    const sun = new DirectionalLight(light.sunColour, light.sunStrength);
    sun.castShadow = true;
    sun.shadow.radius = light.shadowSoftness;
    sun.shadow.mapSize.set(SHADOW.detail, SHADOW.detail);
    return sun;
  });
  /** The sides whose shadow is out of date. */
  const stale = new Set<CompareSide>(SIDES);

  let dark = startsDark;
  const { mesh: floor, material: floorShadow } = createShadowFloor(dark ? SHADOW.dark : SHADOW.light);
  const grid = createFloorGrid(dark);
  // The ghosts of old parts are see-through too, and lie over the floor.
  floor.renderOrder = -2;
  grid.mesh.renderOrder = -1;
  const clay = createClay(dark);
  /** The machine, stood upright and turned to its front. */
  const upright = new Group();
  upright.rotation.order = "ZYX";
  scene.add(sky, fill, suns.before, suns.before.target, suns.after, suns.after.target, fill.target, floor, grid.mesh, upright);

  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const farShapes = createFarShapes();
  let revisions: Record<CompareSide, Revision> | undefined;
  let shape: { box: Box3; centre: Vector3; radius: number; corners: Vector3[] } | undefined;

  let mode: CompareMode = "overlay";
  /** Where the line of the slider stands, as a share of the free part. */
  let share = 0.5;
  let together = true;
  let cover: CompareCover = { left: 0, right: 0, top: 0, bottom: 0 };
  let covered: CompareCover = cover;
  let size = { width: 0, height: 0 };
  let chosen: ComparePlace | null = null;
  /** The chosen parts of each side once more, to show through what stands in front of them: all that changed while nothing is chosen. */
  let through: Record<CompareSide, Group | null> = { before: null, after: null };
  /** Whether that is all that changed. */
  let hinting = false;

  const cameras = forEach(() => new PerspectiveCamera(FIELD_OF_VIEW));
  /** The side whose camera you turned last: the other one follows it. Both sides look through it while they turn together. */
  let led: CompareSide = "before";
  const rigs = forEach((side) => {
    cameras[side].up.copy(UP);
    const controls = new OrbitControls(cameras[side], renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = LOWEST;
    controls.enabled = side === led;
    return controls;
  });
  let glide: { from: Record<CompareSide, Spot>; to: Record<CompareSide, Spot>; done: number; seconds: number } | undefined;
  /** The camera is where you put it: it stays there when a card opens beside it. */
  let yours = false;
  let dirty = true;
  let movedAt = -Infinity;
  let loads = 0;
  let live = true;
  /** The shaders are made, so a picture never makes the page wait for them. */
  let ready = false;
  const ease = createEase();

  /** The dimension of what you look at, and whether it shows now. */
  const measures = createMeasures();
  let toMeasure: CompareMeasure | null = null;
  let measured = false;
  /** The one kind of change that has its colour, or all of them. */
  let only: CompareKind | null = null;
  let hidesSame = false;
  let showsGrid = true;
  const pins = forEach(() => ({ pins: createPins(), tags: createLabels() }));
  let shownPins: readonly ComparePin[] = [];
  let shownTags: readonly CompareTag[] = [];
  /** The numbers of the pins on the newer file at the slider's right, and whether each shows. */
  const newPins = new Map<number, boolean>();
  if (getComputedStyle(container).position === "static") container.style.position = "relative";
  container.append(measures.layer);
  measures.setDark(dark);
  for (const side of SIDES) {
    // A number that steps over a tag has its line behind the tag.
    container.append(pins[side].pins.layer, pins[side].tags.layer);
    pins[side].pins.setDark(dark);
    pins[side].tags.setDark(dark);
  }

  let tellView: ((axes: number[]) => void) | undefined;
  let toldView: number[] = [];
  let tellSquare: ((metres: number) => void) | undefined;
  let toldSquare = 0;
  let tellLine: ((left: number) => void) | undefined;
  let tellPick: ((place: { side: CompareSide; path: string } | null) => void) | undefined;

  // ---- What each picture shows ------------------------------------------------------------------

  /** The rectangle a camera's whole picture fills so that its middle is the middle of the free part of a picture `left` to `left + width`, beside the cards of `by`. */
  const pictureIn = (left: number, width: number, side: CompareSide | null, by = covered): Frame => {
    const free = freeOf(side, by);
    const across = (free.left + free.right) / 2;
    const down = (by.top + size.height - by.bottom) / 2;
    const [wide, high] = [2 * Math.max(across - left, left + width - across), 2 * Math.max(down, size.height - down)];
    return { left: across - wide / 2, top: down - high / 2, width: wide, height: high };
  };
  /** The free part of the view between the cards, or of its half `side` when each revision has one. */
  const freeOf = (side: CompareSide | null, by = covered) => {
    const half = Math.round(size.width / 2);
    if (mode !== "side" || !side) return { left: by.left, right: size.width - by.right };
    return side === "before" ? { left: by.left, right: half } : { left: half, right: size.width - by.right };
  };
  /** Where the slider's line stands, in whole pixels from the left. */
  const lineAt = () => {
    const free = freeOf(null);
    return Math.round(free.left + (free.right - free.left) * share);
  };
  const cameraOf = (side: CompareSide) => cameras[mode === "side" && !together ? side : led];

  function panes(): Pane[] {
    if (mode === "overlay") return [{ side: null, left: 0, width: size.width, camera: cameras[led], picture: pictureIn(0, size.width, null) }];
    if (mode === "slider") {
      const line = Math.min(size.width, Math.max(0, lineAt()));
      const picture = pictureIn(0, size.width, null);
      return [
        { side: "before", left: 0, width: line, camera: cameras[led], picture },
        { side: "after", left: line, width: size.width - line, camera: cameras[led], picture },
      ];
    }
    const half = Math.round(size.width / 2);
    return [
      { side: "before", left: 0, width: half, camera: cameraOf("before"), picture: pictureIn(0, half, "before") },
      { side: "after", left: half, width: size.width - half, camera: cameraOf("after"), picture: pictureIn(half, size.width - half, "after") },
    ];
  }

  /** Shows what belongs to `side`'s picture: its changed parts and its sun. Both revisions, the old one as ghosts, for `null`. */
  function setScene(side: CompareSide | null) {
    if (!revisions) return;
    const { before, after } = revisions;
    before.made.changed.visible = side !== "after";
    before.made.near.visible = side === null;
    after.made.changed.visible = side !== "before";
    // Over each other, the newer parts show through: of the older ones only what is gone.
    if (through.before) through.before.visible = side === "before" || (side === null && (hinting || !through.after));
    if (through.after) through.after.visible = side !== "before";
    suns.before.visible = side === "before";
    suns.after.visible = side !== "before";
  }

  /** The older revision's changed parts as they are, or as ghosts over the newer one. */
  function dress() {
    if (!revisions) return;
    const ghosts = mode === "overlay";
    for (const drawn of revisions.before.made.changed.children as InstancedMesh[]) {
      const pane = isPane(drawn);
      drawn.material = pane ? (ghosts ? clay.paneGhost : clay.panePaint) : ghosts ? clay.ghost : clay.paint;
      drawn.renderOrder = pane ? GHOST_ORDER.pane : ghosts ? GHOST_ORDER.ghost : 0;
      drawn.castShadow = !ghosts && !pane;
    }
  }

  function colour() {
    if (!revisions) return;
    const { before, after } = revisions;
    const [old, now] = chosen ? [piecesPaths(before.made.parts, chosen.old), piecesPaths(after.made.parts, chosen.new)] : [null, null];
    // A chosen thing that looks the same in both files, such as one that only has a new name, takes nothing from the others.
    const some = old && now && ([...old].some((path) => before.kinds.has(path)) || [...now].some((path) => after.kinds.has(path)));
    colourChanges(before.made.changed, before.kinds, { chosen: some ? old : null, only, dark });
    colourChanges(after.made.changed, after.kinds, { chosen: some ? now : null, only, dark });
    unmark();
    hinting = !some;
    if (some) through = { before: throughAll(before.made.changed, old, before.kinds, clay), after: throughAll(after.made.changed, now, after.kinds, clay) };
    else {
      // Over each other, the ghost of an old part stands beside its new place, so only what is gone is told here.
      const hinted = ({ kinds }: Revision, told = (_: CompareKind) => true) => new Set([...kinds].flatMap(([path, kind]) => (told(kind) && (!only || kind === only) ? [path] : [])));
      through = {
        before: throughAll(before.made.changed, hinted(before, (kind) => mode !== "overlay" || kind === "removed"), before.kinds, clay, true),
        after: throughAll(after.made.changed, hinted(after), after.kinds, clay, true),
      };
    }
    for (const side of SIDES) if (through[side]) revisions[side].made.group.add(through[side]);
    upright.updateMatrixWorld(true);
    dirty = true;
  }

  /** Takes away what shows through. Its shapes are the parts' own, and stay. */
  function unmark() {
    for (const side of SIDES) {
      through[side]?.removeFromParent();
      for (const drawn of through[side]?.children ?? []) (drawn as InstancedMesh).dispose();
    }
    through = { before: null, after: null };
  }

  // ---- Drawing ----------------------------------------------------------------------------------

  /** Draws one picture and its marks, which keep clear of the ones in `taken`. */
  function drawPane({ side, left, width, camera, picture }: Pane, taken: Taken[]) {
    if (width < 1) return;
    camera.aspect = picture.width / picture.height;
    const [wholeWidth, wholeHeight, , top, , height] = viewOffset(picture, size);
    camera.setViewOffset(wholeWidth, wholeHeight, left - picture.left, top, width, height);
    setScene(side);
    const sun = side ?? "after";
    if (stale.delete(sun)) renderer.shadowMap.needsUpdate = true;
    renderer.setViewport(left, 0, width, size.height);
    renderer.setScissor(left, 0, width, size.height);
    // A far shape is told by how big it is on screen, in a picture as high as the camera's own.
    farShapes.draw(camera, size.height * renderer.getPixelRatio(), () => renderer.render(scene, camera));
    const marks = pins[side ?? "after"];
    const split = mode === "slider";
    // The slider's line passes under a mark that stands right at it, so its number stays whole.
    for (const { layer } of [marks.pins, marks.tags]) Object.assign(layer.style, { left: `${left}px`, right: "auto", width: `${width}px`, overflow: split ? "visible" : "hidden", zIndex: split ? "3" : "" });
    // The top of the picture never cuts a mark, nor does the slider's line: it shows whole, or not at all once its point is past them.
    const fits = (y: number) => y >= PIN_HEIGHT;
    const here = (x: number) => !split || (x >= 0 && x <= width);
    marks.tags.draw(camera, width, size.height, { taken, left, shows: (_, x, y) => fits(y) && here(x) });
    // On the slider a question has one pin: at its newer parts, or at its older ones while the line hides the newer.
    marks.pins.draw(camera, width, size.height, {
      taken,
      left,
      shows({ n }, x, y) {
        if (split && side === "after") newPins.set(n, here(x));
        return fits(y) && (side === "before" && newPins.has(n) ? !newPins.get(n) : here(x));
      },
    });
  }

  function draw() {
    if (!ready || !shape || size.width === 0) return;
    const { target } = rigs[led];
    const { camera, picture } = panes()[0]!;
    const seen = grid.zoom((2 * camera.position.distanceTo(target) * HALF_VIEW_TAN) / picture.height);
    if (seen !== toldSquare) tellSquare?.((toldSquare = seen));
    renderer.setScissorTest(false);
    renderer.clear();
    renderer.setScissorTest(true);
    newPins.clear();
    // The slider's two halves are one picture, so their marks keep clear of each other. Side by side each half cuts its own.
    const taken: Taken[] = [];
    for (const pane of panes().reverse()) drawPane(pane, mode === "side" ? [] : taken);
    measures.draw(camera, size.width, size.height);
    // An overlay has one picture: the marks of the other half go.
    for (const { layer } of [pins.before.pins, pins.before.tags]) layer.style.visibility = mode === "overlay" ? "hidden" : "visible";
    const axes = tellView && newAxes(camera, toldView);
    if (axes) tellView?.((toldView = axes));
  }

  /** Draws as sharp as the movement allows now. */
  function sharpen(moving: boolean) {
    const ratio = screenPixels * sharpnessOf(1, size.width * size.height * screenPixels ** 2, { moving, busy: false, share: ease.share });
    if (renderer.getPixelRatio() === ratio) return;
    renderer.setPixelRatio(ratio);
    dirty = true;
  }

  /** Moves the camera a step along its glide. Says whether it still goes. */
  function step(seconds: number): boolean {
    if (!glide) return false;
    glide.done = Math.min(1, glide.done + seconds / glide.seconds);
    const t = easeInOut(glide.done);
    for (const side of SIDES) {
      const [from, to] = [glide.from[side], glide.to[side]];
      const start = from.position.clone().sub(from.target);
      const end = to.position.clone().sub(to.target);
      const distance = start.length() * (end.length() / start.length()) ** t;
      rigs[side].target.lerpVectors(from.target, to.target, t);
      cameras[side].position.copy(rigs[side].target).addScaledVector(turnToward(start.normalize(), end.normalize(), t), distance);
      cameras[side].lookAt(rigs[side].target);
    }
    if (glide.done === 1) glide = undefined;
    return true;
  }

  /** The view follows a card beside it that opens, folds or changes width. Says whether it still goes. */
  function follow(seconds: number): boolean {
    const keys = ["left", "right", "top", "bottom"] as const;
    if (keys.every((key) => covered[key] === cover[key])) return false;
    covered = still || !shape ? cover : (Object.fromEntries(keys.map((key) => [key, toward(covered[key], cover[key], seconds)])) as CompareCover);
    tellLine?.(lineAt());
    return true;
  }

  let last = performance.now();
  let request = 0;
  let moving = false;
  const tick = (now: number) => {
    request = requestAnimationFrame(tick);
    const seconds = Math.min((now - last) / 1000, 0.1);
    last = now;
    // A camera a glide holds has its controls after it, not beside it.
    const went = [follow(seconds), step(seconds), ...(glide ? [] : SIDES.map((side) => rigs[side].enabled && rigs[side].update(seconds)))].some(Boolean);
    if (went) {
      if (moving && ease.took(seconds)) dirty = true;
      movedAt = now;
      moving = true;
      if (together || mode !== "side") follower();
    } else if (moving && now - movedAt > REST_MS) {
      moving = false;
      ease.rest();
    }
    sharpen(moving);
    if (!went && !dirty) return;
    dirty = false;
    draw();
  };

  /** The camera you don't turn stands where the other one does, for the moment they part. */
  function follower() {
    const other = led === "before" ? "after" : "before";
    cameras[other].position.copy(cameras[led].position);
    cameras[other].quaternion.copy(cameras[led].quaternion);
    rigs[other].target.copy(rigs[led].target);
  }

  // ---- Where the camera goes ----------------------------------------------------------------------

  /** How far the camera sees and may go, for a machine this big. */
  function reach(distance: number) {
    const { radius } = shape!;
    for (const side of SIDES) {
      rigs[side].minDistance = Math.min(radius * 0.02, distance / 3);
      rigs[side].maxDistance = Math.max(rigs[side].maxDistance === Infinity ? 0 : rigs[side].maxDistance, distance * 4);
      cameras[side].near = Math.min(radius / 200, distance / 20);
      cameras[side].far = rigs[side].maxDistance + radius * 6;
      cameras[side].updateProjectionMatrix();
    }
  }

  /** Where a camera of `side` stands to see `corners` from `from`, with `roomy` times as much round them. */
  function spotOf(side: CompareSide, corners: Vector3[], from: Vector3, roomy: number): Spot {
    const centre = new Box3().setFromPoints(corners).getCenter(new Vector3());
    // Framed for where the cards are going, so a card that opens never makes the camera go twice.
    const free = freeOf(side, cover);
    const half = Math.round(size.width / 2);
    const picture = mode === "side" ? pictureIn(side === "before" ? 0 : half, half, side, cover) : pictureIn(0, size.width, null, cover);
    const high = picture.height / FILL;
    const [across, up] = [(free.right - free.left) / high, (size.height - cover.top - cover.bottom) / high];
    const { distance, shift } = fit(seenFrom(corners, centre, from), HALF_VIEW_TAN * Math.max(across, 0.1), HALF_VIEW_TAN * Math.max(up, 0.1));
    const least = (shape!.radius * LEAST_FRAMED) / HALF_VIEW_TAN;
    const target = centre.add(shift);
    return { target, position: target.clone().addScaledVector(from, Math.max(distance * roomy, least)) };
  }

  /** The pieces of a place on both sides, where they are drawn. */
  const piecesOf = (place: ComparePlace): Piece[] => (revisions ? [...piecesAt(revisions.before.made.parts, place.old), ...piecesAt(revisions.after.made.parts, place.new)] : []);

  function boxOf(pieces: readonly Piece[]): Box3 {
    const box = new Box3();
    const own = new Box3();
    const placed = new Matrix4();
    for (const { mesh, copy } of pieces) {
      mesh.geometry.boundingBox ?? mesh.geometry.computeBoundingBox();
      placed.copy(mesh.matrixWorld);
      if (copy !== undefined) placed.multiply((mesh as InstancedMesh).getMatrixAt(copy, new Matrix4()));
      box.union(own.copy(mesh.geometry.boundingBox!).applyMatrix4(placed));
    }
    return box;
  }

  /** Every piece where it stands, found once: nothing moves here. */
  let stands: { all: Placed[]; old: Placed[] } | undefined;
  /** The way to look at a place where the least of the machine stands in front of it, near the way the camera looks now. */
  function clearWay(corners: Vector3[], pieces: readonly Piece[]): Vector3 {
    const now = cameras[led].position.clone().sub(rigs[led].target).normalize();
    const around = Math.atan2(now.y, now.x);
    const ways = [now, ...HEIGHTS.flatMap((height) => ROUND.map((round) => ({ height, round }))).sort((a, b) => Math.abs(a.round) - Math.abs(b.round)).map(({ height, round }) => {
      const [flat, turn] = [Math.cos((height * Math.PI) / 180), around + (round * Math.PI) / 180];
      return new Vector3(Math.cos(turn) * flat, Math.sin(turn) * flat, Math.sin((height * Math.PI) / 180));
    })];
    const lenses = ways.map((way) => {
      const { position, target } = spotOf(led, corners, way, ROOM_ROUND);
      const camera = cameras[led].clone();
      camera.clearViewOffset();
      camera.position.copy(position);
      camera.lookAt(target);
      camera.updateMatrixWorld(true);
      return [{ camera, target }];
    });
    const own = new Set(pieces.map(({ mesh, copy }) => `${mesh.id}:${copy}`));
    const isOwn = ({ mesh, copy }: Placed) => own.has(`${mesh.id}:${copy}`);
    stands ??= { all: [...placedIn(revisions!.after.made.same, ({ mesh }) => isPane(mesh)), ...placedIn(revisions!.after.made.changed, () => false)], old: placedIn(revisions!.before.made.changed, () => false) };
    const { all } = stands;
    const old = stands.old.filter(isOwn);
    return ways[clearestWay(lenses, { looked: [...all.filter(isOwn), ...old], others: all.filter((piece) => !isOwn(piece)) })]!;
  }

  const cornersOf = ({ min, max }: Box3) => Array.from({ length: 8 }, (_, at) => new Vector3(at & 1 ? min.x : max.x, at & 2 ? min.y : max.y, at & 4 ? min.z : max.z));

  /** The way to look at `place`, or null when it has no parts. */
  const wayTo = (place: ComparePlace): Vector3 | null => {
    const pieces = shape && size.width > 0 ? piecesOf(place) : [];
    return pieces.length > 0 ? clearWay(cornersOf(boxOf(pieces)), pieces) : null;
  };

  /** Frames the chosen place, or the whole machine when there is none, in `seconds`. Both cameras look from the same side. */
  function frame(from: Vector3 | null, seconds: number) {
    if (!shape || size.width === 0) return;
    const pieces = chosen ? piecesOf(chosen) : [];
    const corners = pieces.length > 0 ? cornersOf(boxOf(pieces)) : shape.corners;
    const now = glide ? glide.to[led].position.clone().sub(glide.to[led].target) : cameras[led].position.clone().sub(rigs[led].target);
    const way = from ?? (now.lengthSq() > 0 ? now.normalize() : START.clone());
    const to = forEach((side) => spotOf(side, corners, way, pieces.length > 0 ? ROOM_ROUND : 1));
    // Turning together, both halves are one camera: they have the same width, but for a card on one side.
    if (together || mode !== "side") to.after = to.before = to[led];
    reach(Math.max(to.before.position.distanceTo(to.before.target), to.after.position.distanceTo(to.after.target)));
    const at = forEach((side) => ({ target: rigs[side].target.clone(), position: cameras[side].position.clone() }));
    // A drag coasts on for a moment after you let go. With easing off the controls finish it at once, so it can't move the view that is framed now.
    for (const side of SIDES) {
      rigs[side].enableDamping = false;
      rigs[side].update();
      rigs[side].enableDamping = true;
    }
    if (seconds > 0 && !still) {
      glide = { from: at, to, done: 0, seconds };
    } else {
      glide = undefined;
      for (const side of SIDES) {
        rigs[side].target.copy(to[side].target);
        cameras[side].position.copy(to[side].position);
        rigs[side].update();
      }
    }
    dirty = true;
  }

  // ---- The page's hand ------------------------------------------------------------------------------

  const sideAt = (left: number): CompareSide => (left < (mode === "slider" ? lineAt() : Math.round(size.width / 2)) ? "before" : "after");
  let pressed: { x: number; y: number; id: number } | undefined;
  /** Whose camera the pointer turns: the half it is over, when they don't turn together. Heard before the controls hear it. */
  const lead = (event: PointerEvent | WheelEvent) => {
    if (mode === "side" && !together) led = sideAt(event.clientX - container.getBoundingClientRect().left);
    for (const side of SIDES) rigs[side].enabled = side === led;
  };
  const press = (event: PointerEvent) => {
    lead(event);
    pressed = { x: event.clientX, y: event.clientY, id: event.pointerId };
  };
  const release = (event: PointerEvent) => {
    const from = pressed;
    pressed = undefined;
    if (!from || from.id !== event.pointerId || event.button !== 0 || Math.hypot(event.clientX - from.x, event.clientY - from.y) > CLICK_WITHIN) return;
    tellPick?.(pickAt(event));
  };
  container.addEventListener("pointerdown", press, { capture: true });
  container.addEventListener("wheel", lead, { capture: true, passive: true });
  renderer.domElement.addEventListener("pointerup", release);
  for (const side of SIDES)
    rigs[side].addEventListener("start", () => {
      yours = true;
      glide = undefined;
    });

  /** The part under the pointer, and which revision's it is. */
  function pickAt(event: PointerEvent): { side: CompareSide; path: string } | null {
    if (!revisions || !shape) return null;
    const box = container.getBoundingClientRect();
    const [x, y] = [event.clientX - box.left, event.clientY - box.top];
    const pane = panes().find(({ left, width }) => x >= left && x < left + width);
    if (!pane) return null;
    const { side, left, width, camera } = pane;
    const ray = new Raycaster();
    drawOnly(pane);
    ray.setFromCamera(new Vector2(((x - left) / width) * 2 - 1, 1 - (y / size.height) * 2), camera);
    const { before, after } = revisions;
    const old = new Set(before.made.changed.children);
    const isOld = (piece: Piece) => old.has(piece.mesh);
    const hides = ({ mesh }: Piece) => mesh.parent === through.before || mesh.parent === through.after || (side === "after" ? old.has(mesh) : side === "before" && mesh.parent === after.made.changed) || mesh.parent === before.made.near || (mesh.parent === after.made.same && (hidesSame || isPane(mesh)));
    const parts: PartIndex = { ...after.made.parts, pathOf: (piece) => `${isOld(piece) ? "before" : "after"}:${(piece.mesh.userData.paths as string[])[piece.copy ?? 0]}` };
    const met = pick(upright, parts, ray, hides);
    if (!met) return null;
    const cut = met.indexOf(":");
    return { side: met.slice(0, cut) as CompareSide, path: met.slice(cut + 1) };
  }
  /** Sets a picture's camera up as for drawing, with nothing drawn. */
  function drawOnly({ left, width, camera, picture }: Pane) {
    camera.aspect = picture.width / picture.height;
    camera.setViewOffset(picture.width, picture.height, left - picture.left, -picture.top, width, size.height);
    camera.updateMatrixWorld(true);
  }

  // ---- Marks ------------------------------------------------------------------------------------

  /** Measures what you look at, in an overlay alone: elsewhere its two places are in two pictures. */
  function placeMeasure({ before, after }: Record<CompareSide, Revision>) {
    const what = mode === "overlay" ? toMeasure : null;
    measured = measures.show(what, boxOf(piecesAt(before.made.parts, what?.old ?? [])), boxOf(piecesAt(after.made.parts, what?.new ?? [])));
  }

  /** Stands the pins and tags on their parts: each side's on its own revision, and an overlay's where the part is now, or was. */
  function placeMarks() {
    if (!revisions) return;
    const { before, after } = revisions;
    placeMeasure(revisions);
    const tags = shownTags.filter(({ spare }) => !(spare && measured));
    const found = (index: PartIndex, paths: readonly string[], as: string) => (paths.some((path) => index.piecesOf(path).length > 0) ? paths.map((path) => as + path) : null);
    const both = { ...after.made.parts, piecesOf: (path: string) => (path.startsWith("<") ? before : after).made.parts.piecesOf(path.slice(1)) };
    const pathsOn = (side: CompareSide, { old, new: now }: ComparePlace) => {
      const [was, is] = [found(before.made.parts, old, "<"), found(after.made.parts, now, ">")];
      if (mode === "overlay") return is ?? was ?? [];
      // The older revision keeps only what changed. What is the same in both stands where the newer one has it.
      return (side === "before" ? (was ?? (old.length > 0 ? is : null)) : is) ?? [];
    };
    for (const side of SIDES) {
      const on = <T extends ComparePlace>(items: readonly T[]) => items.map((item) => ({ ...item, paths: pathsOn(side, item) })).filter(({ paths }) => paths.length > 0);
      pins[side].pins.show(on(shownPins));
      // A tag says what became of a part, so it stands once: where the part is now, or where it was when it is gone.
      pins[side].tags.show(on(tags.filter((tag) => mode === "overlay" || (side === "after") === Boolean(found(after.made.parts, tag.new, "")))));
      for (const marks of [pins[side].pins, pins[side].tags]) marks.place(upright, both, () => false, UP);
    }
    dirty = true;
  }

  // ---- Loading ------------------------------------------------------------------------------------


  /** Puts two loaded models on the stage in place of what stood there. `went`: where the whole machine is in the newer file. */
  function put(models: Record<CompareSide, Awaited<ReturnType<typeof loadModel>>>, changes: PartChanges, went: Move, looks: Record<CompareSide, Materials>) {
    unmark();
    const old = revisions;
    stands = undefined;
    const standing = old && standingOf(old.after.made.same, old.after.made.parts);
    const kinds = forEach((side) => changesOf(side, changes));
    revisions = {
      before: { kinds: kinds.before, made: takeApart(models.before, kinds.before, clay, false, looks.before) },
      after: { kinds: kinds.after, made: takeApart(models.after, kinds.after, clay, true, looks.after) },
    };
    const { before, after } = revisions;
    // Back to where it was in the older file, in the metres of the model.
    const back = undo(went);
    after.made.group.matrixAutoUpdate = false;
    after.made.group.matrix.set(back[0]!, back[1]!, back[2]!, back[3]! / 1000, back[4]!, back[5]!, back[6]!, back[7]! / 1000, back[8]!, back[9]!, back[10]!, back[11]! / 1000, 0, 0, 0, 1);
    if (old) for (const side of SIDES) upright.remove(old[side].made.group);
    upright.add(before.made.group, after.made.group);
    upright.updateMatrixWorld(true);
    if (standing) farShapes.pair(standing, standingOf(after.made.same, after.made.parts));
    if (old) for (const side of SIDES) old[side].made.dispose();
    after.made.same.visible = !hidesSame;
    dress();
    colour();
    measure();
    placeMarks();
    for (const side of SIDES) stale.add(side);
  }

  /** Measures the machine, both revisions of it, and puts the floor and the lights round it. */
  function measure() {
    const pieces = SIDES.flatMap((side) => revisions![side].made.group.children.filter((group) => group !== revisions!.before.made.near && group !== through[side]).flatMap((group) => (group.children as InstancedMesh[]).flatMap((mesh) => Array.from({ length: mesh.count }, (_, copy): Piece => ({ mesh, copy })))));
    const corners: Vector3[] = [];
    const placed = new Matrix4();
    const box = new Box3();
    for (const { mesh, copy } of pieces) {
      mesh.geometry.boundingBox ?? mesh.geometry.computeBoundingBox();
      placed.multiplyMatrices(mesh.matrixWorld, (mesh as InstancedMesh).getMatrixAt(copy!, new Matrix4()));
      for (const corner of cornersOf(mesh.geometry.boundingBox!)) {
        corner.applyMatrix4(placed);
        box.expandByPoint(corner);
        corners.push(corner);
      }
    }
    const centre = box.getCenter(new Vector3());
    const radius = box.getSize(new Vector3()).length() / 2 || 1;
    shape = { box, centre, radius, corners };
    const around = (light.sunDirection * Math.PI) / 180;
    const high = (light.sunHeight * Math.PI) / 180;
    const from = new Vector3(Math.cos(around) * Math.cos(high), Math.sin(around) * Math.cos(high), Math.sin(high));
    for (const side of SIDES) {
      const sun = suns[side];
      sun.position.copy(centre).addScaledVector(from, radius * 3);
      sun.target.position.copy(centre);
      Object.assign(sun.shadow.camera, { left: -radius, right: radius, top: radius, bottom: -radius, near: radius * 0.1, far: radius * 6 });
      sun.shadow.camera.updateProjectionMatrix();
      sun.shadow.bias = -0.0004;
      sun.shadow.normalBias = radius * 0.001;
    }
    fill.position.copy(centre).add(new Vector3(-from.x, -from.y, 0.36).normalize().multiplyScalar(radius * 2));
    fill.target.position.copy(centre);
    floor.scale.setScalar(radius * 8);
    floor.position.set(centre.x, centre.y, box.min.z - radius * UNDER.shadow);
    grid.mesh.visible = showsGrid;
    grid.place(centre, box.min.z - radius * UNDER.grid, radius);
  }

  const watch = new ResizeObserver(() => {
    const { width, height } = container.getBoundingClientRect();
    if (width === size.width && height === size.height) return;
    size = { width: Math.round(width), height: Math.round(height) };
    renderer.setSize(size.width, size.height);
    ease.again();
    tellLine?.(lineAt());
    if (!yours) frame(null, 0);
    // At once: the canvas is empty at its new size, and would show so until the next picture.
    draw();
  });
  watch.observe(container);
  request = requestAnimationFrame(tick);

  return {
    /**
     * Shows the two revisions: their light models as soon as those are here, and the whole ones in their
     * place after that. `changes` says what became of each part, `went` where the whole machine went in its
     * new file, `placed` how the machine stands, and `looks` the materials chosen for each file's parts. Resolves with true for each as it shows, and rejects when a file can't be opened.
     */
    async show(files: Record<CompareSide, CompareFiles>, changes: PartChanges, went: Move, placed: Pick<Placement, "up" | "front">, looks: Record<CompareSide, Materials>, onShown: (detail: "far" | "full") => void) {
      const ticket = ++loads;
      upright.rotation.set(placed.up === "y" ? Math.PI / 2 : 0, 0, turnOf(placed));
      for (const detail of ["far", "full"] as const) {
        const [before, after] = await Promise.all(SIDES.map((side) => loadModel(files[side][detail])));
        if (ticket !== loads || !live) return;
        put({ before: before!, after: after! }, changes, went, looks);
        if (detail === "far") {
          covered = cover;
          frame(START.clone(), 0);
        }
        // The shaders are made beside the page. The first picture would make it wait for them.
        setScene(panes()[0]!.side);
        await renderer.compileAsync(scene, cameras[led]);
        if (ticket !== loads || !live) return;
        ready = dirty = true;
        onShown(detail);
      }
    },
    setMode(next: CompareMode) {
      if (next === mode) return;
      const halves = (mode === "side" ? 1 : 0) - (next === "side" ? 1 : 0);
      mode = next;
      // With one picture there is one camera again: the one you turned last.
      follower();
      dress();
      colour();
      placeMarks();
      tellLine?.(lineAt());
      if (halves === 0) return;
      // What you chose is looked at from further away in half the width: something else may stand in front of it from there.
      if (!yours) return frame(chosen ? wayTo(chosen) : null, GLIDE.view);
      // Your own view stays, from further away while it has only half the width.
      for (const side of SIDES) cameras[side].position.sub(rigs[side].target).multiplyScalar(HALF_AS_WIDE ** -halves).add(rigs[side].target);
      dirty = true;
    },
    /** Stands the slider's line at `next`, a share of the free part from its left. */
    setLine(next: number) {
      share = Math.min(1, Math.max(0, next));
      tellLine?.(lineAt());
      dirty = true;
    },
    /** `told` hears where the line stands, in pixels from the view's left, each time it moves. */
    watchLine(told?: (left: number) => void) {
      tellLine = told;
      told?.(lineAt());
    },
    /** Where the free part of the view is now, for a line you drag. */
    free: () => freeOf(null),
    /** Whether both halves turn as one. Told so again, the half you turned last leads the other. */
    setTogether(next: boolean) {
      if (next === together) return;
      follower();
      together = next;
      dirty = true;
    },
    setCovered(next: CompareCover) {
      if ((["left", "right", "top", "bottom"] as const).every((key) => cover[key] === next[key])) return;
      cover = next;
      if (!shape) covered = next;
      else if (!yours) frame(null, GLIDE.view);
    },
    setDark(next: boolean) {
      if (next === dark) return;
      dark = next;
      clay.setDark(dark);
      measures.setDark(dark);
      colour();
      grid.setDark(dark);
      floorShadow.opacity = dark ? SHADOW.dark : SHADOW.light;
      for (const side of SIDES) for (const marks of [pins[side].pins, pins[side].tags]) marks.setDark(dark);
      dirty = true;
    },
    /** Leaves its colour to one kind of change alone, or to all of them for null. */
    setOnly(next: CompareKind | null) {
      if (next === only) return;
      only = next;
      colour();
    },
    /** Hides every part that is the same in both files. */
    setHidesSame(next: boolean) {
      if (next === hidesSame) return;
      hidesSame = next;
      if (revisions) revisions.after.made.same.visible = !next;
      for (const side of SIDES) stale.add(side);
      dirty = true;
    },
    setGrid(next: boolean) {
      showsGrid = next;
      grid.mesh.visible = next && shape !== undefined;
      dirty = true;
    },
    /** The numbers and names on the parts, and the dimension of the one you look at. */
    setMarks(nextPins: readonly ComparePin[], nextTags: readonly CompareTag[], nextMeasure: CompareMeasure | null) {
      shownPins = nextPins;
      shownTags = nextTags;
      toMeasure = nextMeasure;
      placeMarks();
    },
    /** Marks `place` as the chosen one and glides to it, from the side where the least stands in front of it. Null marks nothing, and the camera stays. */
    choose(place: ComparePlace | null) {
      chosen = place;
      colour();
      const way = place && wayTo(place);
      if (!way) return;
      yours = false;
      frame(way, GLIDE.change);
    },
    onPick(listener?: typeof tellPick) {
      tellPick = listener;
    },
    /** Hears how wide the smallest floor squares you can see are, in metres. */
    watchSquare(listener?: (metres: number) => void) {
      tellSquare = listener;
      if (toldSquare) listener?.(toldSquare);
    },
    watchView(listener?: (axes: number[]) => void) {
      tellView = listener;
      toldView = [];
      dirty = true;
    },
    viewFrom(side: ViewSide) {
      yours = false;
      frame(directionOf(side), GLIDE.view);
    },
    /** The whole machine again, from where the camera started. */
    resetView() {
      yours = false;
      chosen = null;
      colour();
      frame(START.clone(), GLIDE.view);
    },
    /** The chosen change, or the whole machine, from the side the camera looks from now. */
    fitView() {
      yours = false;
      frame(null, GLIDE.view);
    },
    dispose() {
      live = false;
      cancelAnimationFrame(request);
      watch.disconnect();
      container.removeEventListener("pointerdown", press, { capture: true });
      container.removeEventListener("wheel", lead, { capture: true });
      for (const side of SIDES) {
        rigs[side].dispose();
        suns[side].shadow.dispose();
        pins[side].pins.dispose();
        pins[side].tags.dispose();
        revisions?.[side].made.dispose();
      }
      unmark();
      measures.dispose();
      farShapes.forget();
      clay.dispose();
      grid.dispose();
      floor.geometry.dispose();
      floorShadow.dispose();
      scene.environment?.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    },
  };
}
export type CompareStage = ReturnType<typeof createCompareStage>;

/** The paths of the parts at or inside `paths`. */
const piecesPaths = (parts: PartIndex, paths: readonly string[]) => new Set(piecesAt(parts, paths).flatMap((piece) => parts.pathOf(piece) ?? []));
