import { palette, stageLights, uiColors } from "@kinemate/design/tokens";
import { litBy } from "@kinemate/schema";
import { ACESFilmicToneMapping, Box3, Color, DirectionalLight, LinearSRGBColorSpace, PCFShadowMap, PerspectiveCamera, PMREMGenerator, Raycaster, Scene, SRGBColorSpace, Vector2, Vector3, WebGLRenderer } from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import type { CompareCover } from "./compare-stage.ts";
import { createFloorGrid, createShadowFloor, layFloor } from "./floor-grid.ts";
import { FIELD_OF_VIEW, fit, HALF_VIEW_TAN, LOWEST, seenFrom } from "./framing.ts";
import { aimLights, createSky, standFill, standSun, studioRoom } from "./lights.ts";
import { foldAt, FOLDS, type MakeBuild, type MakePaper, type MakeSheet, newFolded } from "./make-build.ts";
import { createInk } from "./make-ink.ts";
import { createMakeParts, type MakeMoves, type MakeShownPart } from "./make-parts.ts";
import { createSheet } from "./make-sheet.ts";
import { createMarks } from "./marks.ts";
import { sharpnessOf } from "./pace.ts";
import { cornersOfBox, shapeBox, standsAt } from "./part-index.ts";
import { CLICK_WITHIN, pick } from "./picking.ts";
import { type Frame, toward, viewOffset } from "./picture-frame.ts";
import { createPins } from "./pins.ts";
import { softenShadows } from "./soft-shadow.ts";
import { directionOf, easeInOut, newAxes, turnToward, type ViewSide } from "./views.ts";

/** A number on a part, by the part's id. */
export type MakeNumber = { part: string; n: number };
/** Where the parts of the machine may go, as a box in mm. */
export type MakeReach = { from: readonly [x: number, y: number, z: number]; to: readonly [x: number, y: number, z: number] };

/** Where the camera starts, as a direction from the machine's centre: as on the Model page. */
const START = new Vector3(2250, -3100, 1580).normalize();
const UP = new Vector3(0, 0, 1);
/** How much of the free part of the view the machine fills. */
const FILL = 0.88;
/** The camera glides to a view in this long, in seconds, and to a machine that grew out of the picture a little slower. */
const GLIDE = { view: 0.45, grown: 0.7 };
/** How long after the last movement the picture is drawn sharp again, in milliseconds. */
/** The lime mark blinks and a part pulses at most this often, in milliseconds. */
const BEAT_MS = 33;
const SHADOW = { light: 0.28, dark: 0.5, detail: 2048 };
/** The light and the floor are made for a machine this much bigger than it is, and for another only once it grew past that or shrank to a part of it: a size you pull never makes the shadow swim. */
const ROOM = { more: 1.12, least: 0.6 };
/** The floor while there is no part yet, in metres. */
const EMPTY = 0.25;
/** The machine is in mm, and the scene in metres. */
const MM = 0.001;

/** The stage's own fill, as `--fill-stage` of the page mixes it, in the numbers the screen gets. */
const paperOf = (dark: boolean, into: Color) => {
  const raw = (hex: string) => new Color().setStyle(hex, LinearSRGBColorSpace);
  return dark ? into.lerpColors(raw(palette.carbon), raw(uiColors.dark.surface), 0.45) : into.copy(raw(uiColors.light.hover));
};

const between = (ends: readonly [number, number], share: number) => ends[0] + (ends[1] - ends[0]) * share;

type Spot = { target: Vector3; position: Vector3 };

/**
 * A machine that is being made, in a 3D view: a block for each part that is not drawn yet, and the real part in its
 * place once it is. A picture is drawn only when something changed.
 *
 * It throws when the browser can't draw 3D.
 */
export function createMakeStage(container: HTMLElement, startsDark: boolean) {
  const renderer = new WebGLRenderer({ antialias: true, alpha: true });
  const light = litBy();
  Object.assign(renderer, { outputColorSpace: SRGBColorSpace, toneMapping: ACESFilmicToneMapping, toneMappingExposure: light.brightness });
  Object.assign(renderer.shadowMap, { enabled: true, type: PCFShadowMap, autoUpdate: false });
  softenShadows();
  const canvas = renderer.domElement;
  canvas.style.display = "block";
  if (getComputedStyle(container).position === "static") container.style.position = "relative";
  container.append(canvas);
  const screenPixels = Math.min(devicePixelRatio, 2);
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;

  const scene = new Scene();
  /** Makes the room the parts reflect, on the graphics chip. Its picture has Y up. */
  const reflect = () => {
    const maker = new PMREMGenerator(renderer);
    Object.assign(scene, { environment: studioRoom(maker), environmentIntensity: light.reflections });
    scene.environmentRotation.set(Math.PI / 2, 0, 0);
    maker.dispose();
  };
  reflect();
  const sun = new DirectionalLight(light.sunColour, light.sunStrength);
  sun.castShadow = true;
  sun.shadow.radius = light.shadowSoftness;
  sun.shadow.mapSize.setScalar(SHADOW.detail);
  const fill = new DirectionalLight(stageLights.fill, light.fill);
  const [sunFrom, fillFrom] = [new Vector3(), new Vector3()];
  aimLights(light, sunFrom, fillFrom);

  let dark = startsDark;
  const { mesh: floor, material: floorShadow } = createShadowFloor(dark ? SHADOW.dark : SHADOW.light);
  // The grid is drawn after it, and from high above a drawing the two are too close for the depth to tell them apart.
  floorShadow.depthWrite = false;
  const grid = createFloorGrid(dark);
  const machine = createMakeParts(dark, still);
  machine.group.scale.setScalar(MM);
  paperOf(dark, machine.paper);
  machine.coming.paint(dark, 1);
  const sheet = createSheet(machine.paper);
  sheet.setDark(dark);
  machine.group.add(sheet.group);
  const marks = createMarks();
  // Over what fades away, for the chosen part is marked all the while.
  marks.group.renderOrder = 9;
  // What you see through lies over the floor.
  for (const [at, under] of [grid.mesh, floor].entries()) under.renderOrder = -1 - at;
  const pins = createPins();
  pins.setDark(dark);
  container.append(pins.layer);
  scene.add(createSky(), sun, sun.target, fill, fill.target, floor, grid.mesh, machine.group, marks.group);

  const camera = new PerspectiveCamera(FIELD_OF_VIEW);
  camera.up.copy(UP);
  const ink = createInk(renderer, scene, camera, machine.group);
  /** A camera to try a view with. */
  const lens = camera.clone();
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = LOWEST;

  let size = { width: 0, height: 0 };
  let cover: CompareCover = { left: 0, right: 0, top: 0, bottom: 0 };
  let covered = cover;
  let parts: readonly MakeShownPart[] = [];
  let reach: MakeReach | null = null;
  /** The corners of every part at rest and of where they may go, in the scene. */
  let corners: Vector3[] = cornersOfBox(new Box3(new Vector3(-EMPTY, -EMPTY, 0), new Vector3(EMPTY, EMPTY, EMPTY)));
  /** What the light and the floor are made for. */
  let lit = { centre: new Vector3(), radius: 0, floor: 0 };
  let radius = EMPTY;
  let chosen: string | null = null;
  let numbers: readonly MakeNumber[] = [];
  /** The camera has the machine in its picture, and is where you put it since. */
  let framed = false;
  let yours = false;
  let glide: { from: Spot; to: Spot; done: number; seconds: number } | undefined;
  let dirty = true;
  /** The shadow is out of date. */
  let stale = true;
  let live = true;
  /** The shaders are made, so a picture never makes the page wait for them. */
  let ready = false;
  /** The drawing of the machine, where it stands on the page right now, and what plays of how the parts come in. */
  let film: { sheet: MakeSheet | null; build: MakeBuild | null } = { sheet: null, build: null };
  const paper = { zero: [0, 0] as [number, number], scale: 1, ground: 0 };
  /** The page said where the drawing stands. From then on only the page moves it. */
  let placed = false;
  /** How far the drawing is folded, from 0, where the page shows it, to `FOLDS.done`, where the machine stands, and the moment of how the parts come in. Both in seconds. */
  let [fold, played] = [FOLDS.done, 0];
  const folded = newFolded();
  const drawing = () => film.sheet !== null && fold < FOLDS.done;
  /** The page shows the drawing, and only the grid under it is ours. */
  const flat = () => film.sheet !== null && fold === 0;
  let tellView: ((axes: number[]) => void) | undefined;
  let toldView: number[] = [];
  /** The part somebody watches: its middle is told in pixels with each picture. */
  let spot: { part: string; tell: (x: number, y: number) => void } | undefined;
  let tellPick: ((part: string | null) => void) | undefined;

  // ---- The camera -----------------------------------------------------------------------------------

  /** The free part of the view between the cards of `by`, and the picture whose middle is its middle. */
  function pictureIn(by: CompareCover): Frame & { free: { width: number; height: number } } {
    const free = { width: Math.max(size.width - by.left - by.right, size.width * 0.1), height: Math.max(size.height - by.top - by.bottom, size.height * 0.1) };
    const [aside, down] = [by.left - by.right, by.top - by.bottom];
    const [width, height] = [size.width + Math.abs(aside), size.height + Math.abs(down)];
    return { left: Math.min(aside, 0), top: Math.min(down, 0), width, height, free };
  }

  function look() {
    if (size.width === 0) return;
    const picture = pictureIn(covered);
    camera.aspect = picture.width / picture.height;
    camera.setViewOffset(...viewOffset(picture, size));
    // What you drag stays under the pointer: the controls take the picture to be as high as the view.
    controls.panSpeed = size.height / picture.height;
    dirty = true;
  }

  const spotNow = (): Spot => ({ target: controls.target.clone(), position: camera.position.clone() });
  const wayOf = ({ target, position }: Spot) => position.clone().sub(target).normalize();

  /** Where the camera sees the whole machine from `way`, and how far from it. */
  function spotFrom(way: Vector3): Spot & { distance: number } {
    const picture = pictureIn(cover);
    const middle = new Box3().setFromPoints(corners).getCenter(new Vector3());
    const tan = (HALF_VIEW_TAN * FILL) / picture.height;
    const { distance, shift } = fit(seenFrom(corners, middle, way), tan * picture.free.width, tan * picture.free.height);
    const target = middle.add(shift);
    return { target, position: target.clone().addScaledVector(way, distance), distance };
  }

  /** Lets the camera go as far as `most` from what it looks at, and see the machine from there. */
  function reachTo(most: number) {
    controls.minDistance = radius * 0.05;
    controls.maxDistance = most;
    camera.near = radius / 200;
    camera.far = Math.max(radius * 40, most + radius * 8);
    camera.updateProjectionMatrix();
  }

  /** Frames the whole machine from `way`, in `seconds`. */
  function frame(way: Vector3, seconds: number) {
    if (size.width === 0) return;
    if (leads()) return awayFrom(way);
    const { distance, ...to } = spotFrom(way);
    reachTo(distance * 4);
    // A drag coasts on for a moment after you let go: with no easing it ends at once.
    controls.enableDamping = false;
    controls.update();
    controls.enableDamping = true;
    // Only a view from below goes under the floor.
    controls.maxPolarAngle = way.z < 0 ? Math.PI : Math.max(LOWEST, way.z < Math.cos(LOWEST) ? Math.PI / 2 : 0);
    yours = false;
    dirty = true;
    glide = framed && seconds > 0 && !still ? { from: spotNow(), to, done: 0, seconds } : undefined;
    framed = true;
    if (!glide) stand(to);
  }

  function stand({ target, position }: Spot) {
    controls.target.copy(target);
    camera.position.copy(position);
    controls.update();
    camera.lookAt(target);
  }

  /**
   * The camera's way while the drawing folds: straight above it, where each line is just where the page drew it, and then round to where the
   * machine is seen from. `full` is how far it has to go of it: who takes the camera on the way and then goes back starts from where it is.
   */
  const flight = { from: new Vector3(), to: new Vector3(), far: [0, 0] as [number, number], round: [0, 0] as [number, number], down: [0, 0] as [number, number], full: 1 };
  /** From where the machine was seen before its drawing came, and whether somebody put the camera there. */
  let away: (Spot & { yours: boolean }) | null = null;
  /** Whether the fold leads the camera: until somebody takes it. */
  const leads = () => drawing() && !yours;

  function aim() {
    if (!film.sheet || size.width === 0) return;
    const { zero, scale, ground } = paper;
    const picture = pictureIn(cover);
    // The middle of the camera's picture, as a place on the drawing.
    flight.from.set((picture.left + picture.width / 2 - zero[0]) / scale, (zero[1] - picture.top - picture.height / 2) / scale, ground).multiplyScalar(MM);
    flight.far[0] = ((picture.height / 2 / scale) * MM) / HALF_VIEW_TAN;
    if (!away) away = { ...spotFrom(START), yours: false };
    const way = wayOf(away);
    // It turns round the upright axis and comes down in one, so the picture never spins as it leaves the top.
    const turn = Math.atan2(way.y, way.x) + Math.PI / 2;
    flight.round = [-Math.PI / 2, -Math.PI / 2 + Math.atan2(Math.sin(turn), Math.cos(turn))];
    flight.down = [0, Math.acos(way.z)];
    flight.to.copy(away.target);
    flight.far[1] = away.position.distanceTo(away.target);
    reachTo(Math.max(flight.far[1] * 4, flight.far[0]));
  }

  /** Stands the camera as far on that way as `share`. */
  function lead(share: number) {
    // Straight above, up and down in the picture would be any way. This much off it is too little to see.
    const down = Math.max(1e-5, between(flight.down, share));
    const round = between(flight.round, share);
    const far = flight.far[0] * (flight.far[1] / flight.far[0]) ** share;
    controls.target.lerpVectors(flight.from, flight.to, share);
    camera.position.set(Math.sin(down) * Math.cos(round), Math.sin(down) * Math.sin(round), Math.cos(down)).multiplyScalar(far).add(controls.target);
    camera.lookAt(controls.target);
  }

  /** The machine is seen from `way`, once its drawing is folded. */
  function awayFrom(way: Vector3) {
    away = { ...spotFrom(way), yours: false };
    flight.full = 1;
    aim();
  }

  /** Stands everything as it is now: as far as the drawing is folded, and as the parts come in. */
  function project() {
    // In a run that goes on, what is there rises out of the drawing like a machine that is whole.
    const plays = film.build?.live ? null : film.build;
    foldAt(film.sheet ? fold : FOLDS.done, plays, played, folded);
    // Less motion: it is the drawing or the machine, and nothing folds.
    if (still && fold > 0) foldAt(FOLDS.done, plays, played, folded);
    const ground = paper.ground;
    sheet.group.visible = film.sheet !== null && !flat() && !still && (drawing() || (plays !== null && folded.floor > 0));
    sheet.fold(folded, plays === null);
    grid.show(folded.grid, folded.spread);
    machine.rise(folded.rise, folded.solid, ground);
    if (folded.rise < 1 && fold > 0) stale = true;
    floorShadow.opacity = (dark ? SHADOW.dark : SHADOW.light) * folded.solid;
    marks.group.visible = !drawing();
    pins.layer.style.opacity = String(folded.solid);
    if (film.build && machine.coming.at(played)) stale = true;
    if (marks.shown) marks.follow();
    controls.enabled = !flat();
    if (leads()) lead(Math.min(1, folded.camera / flight.full));
    posed = true;
  }

  /** Whether all of `points` show in the free part of the view, from where the camera is or glides to. */
  function inSight(points: readonly Vector3[]): boolean {
    const { target, position } = glide?.to ?? spotNow();
    const { free, width, height } = pictureIn(cover);
    Object.assign(lens, { aspect: width / height, near: camera.near, far: camera.far });
    lens.position.copy(position);
    lens.lookAt(target);
    lens.updateMatrixWorld(true);
    lens.updateProjectionMatrix();
    const seen = new Vector3();
    return points.every((point) => {
      const { x, y, z } = seen.copy(point).project(lens);
      return z < 1 && Math.abs(x) <= free.width / width && Math.abs(y) <= free.height / height;
    });
  }

  /** Moves the camera a step along its glide. */
  function glideOn(going: NonNullable<typeof glide>, seconds: number) {
    going.done = Math.min(1, going.done + seconds / going.seconds);
    const t = easeInOut(going.done);
    const away = ({ target, position }: Spot) => position.distanceTo(target);
    controls.target.lerpVectors(going.from.target, going.to.target, t);
    const distance = away(going.from) * (away(going.to) / away(going.from)) ** t;
    camera.position.copy(controls.target).addScaledVector(turnToward(wayOf(going.from), wayOf(going.to), t), distance);
    camera.lookAt(controls.target);
    if (going.done < 1) return;
    glide = undefined;
    controls.update();
  }

  // ---- The machine ---------------------------------------------------------------------------------

  /** Measures the machine at rest, with where its parts may go, and keeps the light and the floor round it. */
  function measure() {
    const box = new Box3();
    const own = new Box3();
    const found: Vector3[] = [];
    let ground = Infinity;
    machine.eachAtRest((solid, place) => {
      own.copy(shapeBox(solid));
      if (own.isEmpty()) return;
      for (const corner of cornersOfBox(own)) {
        found.push(corner.applyMatrix4(place).multiplyScalar(MM));
        box.expandByPoint(corner);
        ground = Math.min(ground, corner.z);
      }
    });
    if (found.length === 0) ground = 0;
    else {
      if (reach) found.push(...cornersOfBox(new Box3(new Vector3(...reach.from), new Vector3(...reach.to)).applyMatrix4(machine.group.matrix)));
      corners = found;
      box.setFromPoints(corners);
      radius = box.getSize(new Vector3()).length() / 2 || EMPTY;
    }
    const centre = found.length > 0 ? box.getCenter(new Vector3()) : new Vector3();
    if (!film.sheet) paper.ground = ground;
    const fits = centre.distanceTo(lit.centre) + radius <= lit.radius && radius >= lit.radius * ROOM.least;
    if (fits && ground === lit.floor) return;
    if (!fits) lit = { centre, radius: radius * ROOM.more, floor: ground };
    lit.floor = ground;
    standSun(sun, lit.centre, lit.radius, sunFrom);
    standFill(fill, lit.centre, lit.radius, fillFrom);
    fill.target.position.copy(lit.centre);
    layFloor(floor, grid, lit.centre, lit.radius, ground);
  }

  /** Marks the chosen part where it stands now. */
  function mark() {
    machine.group.updateMatrixWorld(true);
    marks.show(chosen === null ? [] : machine.allOf(chosen));
    dirty = true;
  }

  function placePins() {
    if (pins.shown) pins.place(machine.group, machine.index, () => false, UP);
    dirty = true;
  }

  // ---- Drawing ---------------------------------------------------------------------------------------

  function draw() {
    if (!ready || size.width === 0) return;
    renderer.shadowMap.needsUpdate = stale;
    stale = false;
    grid.zoom((2 * camera.position.distanceTo(controls.target) * HALF_VIEW_TAN) / pictureIn(covered).height);
    renderer.render(scene, camera);
    if (!flat()) ink.draw(camera.position.distanceTo(controls.target), dark, film.sheet ? folded.camera : 1);
    pins.draw(camera, size.width, size.height);
    tellSpot();
    const axes = tellView && newAxes(camera, toldView);
    if (axes) tellView?.((toldView = axes));
  }

  function tellSpot() {
    const [piece] = spot ? machine.allOf(spot.part) : [];
    if (!spot || !piece) return;
    const at = shapeBox(piece.mesh).getCenter(new Vector3()).applyMatrix4(standsAt(piece)).project(camera);
    spot.tell(((at.x + 1) / 2) * size.width, ((1 - at.y) / 2) * size.height);
  }

  /** Draws with all pixels of the screen, as far as a very large one allows. A picture that moves is as sharp as one that rests, or its lines would blur, and jump as it starts and stops. */
  function sharpen() {
    const pixels = size.width * size.height * screenPixels ** 2;
    const ratio = screenPixels * sharpnessOf(1, pixels, { busy: false, moving: false, share: 1 });
    if (pixels === 0 || renderer.getPixelRatio() === ratio) return;
    renderer.setPixelRatio(ratio);
    dirty = true;
  }

  /** The view follows a card beside it that opens, folds or changes width. Says whether it still goes. */
  function follow(seconds: number): boolean {
    const way = (key: keyof CompareCover) => (still || flat() ? cover[key] : toward(covered[key], cover[key], seconds));
    const next = { left: way("left"), right: way("right"), top: way("top"), bottom: way("bottom") };
    if (next.left === covered.left && next.right === covered.right && next.top === covered.top && next.bottom === covered.bottom) return false;
    covered = next;
    look();
    return true;
  }

  /** What beats takes a step: the lime mark, and the parts that are being drawn. */
  function beat(now: number) {
    if (still || flat() || now - beatAt < BEAT_MS || !(marks.shown || machine.pulses)) return;
    beatAt = now;
    marks.blink(now);
    machine.pulse(now);
    dirty = true;
  }

  let beatAt = 0;
  let last = performance.now();
  let request = 0;
  /** The cycle moved the parts since the last picture, or the wheel the camera. */
  let posed = false;
  /** When `tick` came last, by the clock that stands still within one picture of the page, and whether the picture was drawn since. */
  let tickedAt: CSSNumberish | null = null;
  let ahead = false;
  /** What the page moved goes with the lines on the page itself, in the same picture: when `tick` was first in this one, it is drawn here. */
  const together = () => {
    if (document.timeline.currentTime !== tickedAt) return;
    draw();
    dirty = false;
    ahead = true;
  };
  const tick = (now: number) => {
    request = requestAnimationFrame(tick);
    const seconds = Math.min((now - last) / 1000, 0.1);
    last = now;
    tickedAt = document.timeline.currentTime;
    let turned = follow(seconds);
    if (glide) {
      glideOn(glide, seconds);
      turned = true;
    } else if (!leads() && framed && controls.update(seconds)) turned = true;
    // Back above the floor, you stay above it.
    if (!glide && controls.maxPolarAngle > LOWEST && controls.getPolarAngle() < LOWEST) controls.maxPolarAngle = LOWEST;
    const went = turned || posed;
    posed = false;
    const shown = ahead;
    ahead = false;
    const change = machine.step(now);
    if (change.shadow) stale = true;
    if (change.left && chosen !== null) mark();
    beat(now);
    sharpen();
    // Under the drawing nothing of the machine shows, so nothing of it is drawn.
    if (!went && !dirty && (flat() || (!change.went && !stale))) return;
    if (shown && !turned && !dirty && !change.went && !stale) return;
    // The page moved the last picture after this, so it will this one too, and draws it then. If not, the next one is drawn here.
    dirty = shown;
    if (!shown) draw();
  };

  // ---- The page's hand -------------------------------------------------------------------------------

  let pressed: PointerEvent | undefined;
  canvas.addEventListener("pointerdown", (event) => (pressed = event.isPrimary && event.button === 0 ? event : undefined));
  canvas.addEventListener("pointerup", (event) => {
    const moved = pressed?.pointerId === event.pointerId ? Math.hypot(event.clientX - pressed.clientX, event.clientY - pressed.clientY) : Infinity;
    pressed = undefined;
    if (moved > CLICK_WITHIN || !tellPick) return;
    const ray = new Raycaster();
    ray.setFromCamera(new Vector2((event.offsetX / size.width) * 2 - 1, 1 - (event.offsetY / size.height) * 2), camera);
    tellPick(pick(machine.solids, machine.index, ray) ?? null);
  });
  controls.addEventListener("start", () => {
    yours = true;
    glide = undefined;
  });
  // The wheel moves the camera at once, and the next step of the controls finds nothing left to move.
  controls.addEventListener("change", () => (posed = true));
  // The graphics chip was taken away and comes back empty. three.js fills it again, but for the room's light and the shadow, which were made on it.
  canvas.addEventListener("webglcontextrestored", () => {
    reflect();
    ink.forget();
    stale = true;
  });

  const watch = new ResizeObserver(() => {
    const { clientWidth: width, clientHeight: height } = container;
    if (!width || !height || (width === size.width && height === size.height)) return;
    size = { width, height };
    renderer.setSize(width, height);
    look();
    if (leads()) {
      if (!away?.yours) awayFrom(away ? wayOf(away) : START);
      covered = cover;
      look();
      aim();
      project();
    } else if (!yours) frame(framed ? wayOf(glide?.to ?? spotNow()) : START, 0);
    // At once: the canvas is empty at its new size, and would show so until the next picture.
    draw();
  });
  watch.observe(container);
  measure();
  look();
  request = requestAnimationFrame(tick);

  return {
    /** Settles once the first picture can be drawn: the shaders are made beside the page, which would wait for them else. */
    async warm() {
      const spares = machine.spares();
      scene.add(spares.group);
      machine.group.updateMatrixWorld(true);
      await renderer.compileAsync(scene, camera);
      if (live) await ink.warm();
      if (!live) return spares.drop();
      // The chip finishes a shader only when it draws with it: once now, while the page still loads, and not in the middle of a movement.
      renderer.shadowMap.needsUpdate = true;
      renderer.render(scene, camera);
      ink.draw(1, dark, 1);
      scene.remove(spares.group);
      ready = stale = true;
    },
    /** Shows these parts, and keeps the camera where it is, unless the machine is new or grew out of the picture. `next` is where the parts may go. */
    setParts(next: readonly MakeShownPart[], where: MakeReach | null) {
      const fresh = parts.length === 0;
      const inside = framed && !fresh && inSight(corners);
      parts = next;
      reach = where;
      machine.set(next, performance.now(), fresh);
      measure();
      stale = true;
      // What came anew stands where the run has it from its first picture on.
      if (film.build) project();
      if (next.length > 0) {
        if (drawing()) {
          if (fresh) away = null;
          if (!away?.yours) awayFrom(away ? wayOf(away) : START);
          framed = true;
          project();
        } else if (fresh) {
          framed = false;
          frame(START, 0);
        } else if (inside && !inSight(corners)) frame(wayOf(glide?.to ?? spotNow()), GLIDE.grown);
      }
      mark();
      placePins();
    },
    /** Stands the copies where `moves` has them. Cheap: call it for each picture while a cycle plays. */
    pose(moves: MakeMoves) {
      if (!machine.pose(moves)) return;
      project();
      stale = true;
      placePins();
    },
    /** The drawing of the machine, or none. Its lines are needed only from when it starts to fold. */
    setSheet(next: MakeSheet | null) {
      if (next === film.sheet) return;
      film.sheet = next;
      sheet.show(next);
      if (next) {
        paper.ground = next.ground;
        if (!placed) [paper.zero[0], paper.zero[1], paper.scale] = [...next.zero, next.scale];
        aim();
      }
      project();
      dirty = true;
    },
    /** Has the drawing stand there on the page now. Cheap: call it for each picture while somebody moves it. */
    paperAt(x: number, y: number, scale: number) {
      placed = true;
      if (paper.zero[0] === x && paper.zero[1] === y && paper.scale === scale) return;
      paper.zero[0] = x;
      paper.zero[1] = y;
      paper.scale = scale;
      if (!leads()) return;
      aim();
      project();
      together();
    },
    /** How the parts come in, or null: all that are there stand at their places. */
    setBuild(next: MakeBuild | null) {
      if (next === film.build) return;
      film.build = next;
      machine.coming.play(next);
      project();
      stale = true;
    },
    /**
     * Folds the drawing as far as `at`, and shows the moment `seconds` of how the parts come in. Cheap: call it for each picture while it plays.
     * The camera stays with whoever took it, and comes back with them when the drawing does.
     */
    filmAt(at: number, seconds: number) {
      const next = Math.min(FOLDS.done, Math.max(0, at));
      if (next === fold && (seconds === played || flat())) {
        // Under the drawing nothing of the parts shows.
        played = seconds;
        return;
      }
      const back = next < fold && film.sheet !== null && (yours || !drawing());
      if (back && framed) {
        // From where it is now, on the part of the way that is left.
        away = { ...spotNow(), yours: drawing() || yours };
        flight.full = drawing() ? Math.max(1e-3, folded.camera) : 1;
        yours = false;
        glide = undefined;
        [fold, played] = [next, seconds];
        aim();
      } else if (next < fold) glide = undefined;
      const lands = drawing() && next === FOLDS.done && !yours;
      if (lands) [fold, yours] = [FOLDS.done - 1e-6, false];
      [fold, played] = [next, seconds];
      if (flat()) flight.full = 1;
      if (lands && away) {
        stand(away);
        yours = away.yours;
      }
      project();
      together();
    },
    setMarked(copies: readonly string[]) {
      machine.mark(copies);
      dirty = true;
    },
    choose(part: string | null) {
      chosen = part;
      mark();
    },
    setNumbers(next: readonly MakeNumber[]) {
      if (next.length === numbers.length && next.every(({ part, n }, at) => part === numbers[at]!.part && n === numbers[at]!.n)) return;
      numbers = next;
      pins.show(next.map(({ part, n }) => ({ n, paths: [part] })));
      placePins();
    },
    setCovered(next: CompareCover) {
      cover = next;
      // At the start the view stands beside the cards, and doesn't slide there.
      if (!framed) {
        covered = next;
        return look();
      }
      if (leads()) {
        if (!away?.yours) awayFrom(away ? wayOf(away) : START);
        aim();
        project();
      } else if (!yours) frame(wayOf(glide?.to ?? spotNow()), GLIDE.view);
    },
    setDark(next: boolean) {
      dark = next;
      paperOf(next, machine.paper);
      machine.setDark(next);
      sheet.setDark(next);
      grid.setDark(next);
      pins.setDark(next);
      project();
      dirty = true;
    },
    setGrid(next: boolean) {
      grid.mesh.visible = next;
      dirty = true;
    },
    onPick(listener?: (part: string | null) => void) {
      tellPick = listener;
    },
    watchView(listener?: (axes: number[]) => void) {
      tellView = listener;
      toldView = [];
      dirty = true;
    },
    /** Tells where the middle of `part` is in the picture, in pixels, each time it is drawn. */
    watchSpot(part: string | null, tell?: (x: number, y: number) => void) {
      spot = part !== null && tell ? { part, tell } : undefined;
      dirty = true;
    },
    viewFrom: (side: ViewSide) => frame(directionOf(side), GLIDE.view),
    /** The whole machine again, from where the camera started. */
    resetView: () => frame(START, GLIDE.view),
    /** The whole machine, from the side the camera looks from now. */
    fitView: () => frame(wayOf(glide?.to ?? spotNow()), GLIDE.view),
    dispose() {
      live = false;
      cancelAnimationFrame(request);
      watch.disconnect();
      for (const part of [controls, sun.shadow, pins, marks, sheet, ink, machine, grid, floor.geometry, floorShadow, scene.environment, renderer]) part?.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
export type MakeStage = ReturnType<typeof createMakeStage>;
