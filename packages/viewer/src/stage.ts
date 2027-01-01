import { stageLights } from "@kinemate/design/tokens";
import { above, type ArrowChoices, type ArrowSize, carriedThings, type DrawnBox, type FactoryLayout, type FilmHiding, type Graded, gradedBy, hiddenBy, inside, type Level, type Lit, liveStyle, type LiveStyle, type Materials, type PlayedMotion, type Quality, type Scene as SceneName, type SectionCut, type Side, type Up, type VisualStyle } from "@kinemate/schema";
import {
  ACESFilmicToneMapping,
  AgXToneMapping,
  Box3,
  Color,
  DirectionalLight,
  Fog,
  Group,
  HemisphereLight,
  InstancedMesh,
  type Material,
  Matrix4,
  Mesh,
  type Object3D,
  PCFShadowMap,
  PerspectiveCamera,
  Plane,
  PMREMGenerator,
  Raycaster,
  Scene,
  SRGBColorSpace,
  type Texture,
  Vector2,
  Vector3,
  WebGLRenderer,
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { type CameraPose, type CutPose, placeOf, poseIn, samePose, type ViewPose } from "./camera-pose.ts";
import { createFactory } from "./factory/factory.ts";
import { createFarShapes, type Standing, standingOf } from "./far-shapes.ts";
import { createFloorDisc, DISC_RADIUSES, type Floor } from "./floor-disc.ts";
import { createFloorGrid, createShadowFloor } from "./floor-grid.ts";
import { fit, type Seen, seenFrom } from "./framing.ts";
import { createHiding, type Hiding } from "./hiding.ts";
import { createFaceMarker } from "./face-marker.ts";
import { createMotionArrows, type Going } from "./motion-arrows.ts";
import { aroundOf, createMoveArrow, type MoveArrow, movePath, thickOf, travelOf } from "./move-arrow.ts";
import { createCut, cutAlong, cutFacing, sameCut } from "./cut.ts";
import { createLabels, createPins, type Label, type Pin } from "./pins.ts";
import { createMarks } from "./marks.ts";
import { createFading } from "./fading.ts";
import { createFence } from "./fence.ts";
import { boxOf, createMoving, middleOfBox, type Moving, placeOnce } from "./moving.ts";
import { clearestWay, inTheWayOf } from "./cover.ts";
import { fliesPast } from "./fly-past.ts";
import { walkedInto } from "./walked-into.ts";
import { createSeeThrough, inTheWay, MOST_SEE_THROUGH } from "./see-through.ts";
import { softenShadows } from "./soft-shadow.ts";
import { directionOf, easeInOut, leaning, newAxes, turnToward, type ViewSide } from "./views.ts";
import { createEase, createPace, createRest, DETAILED, isSmall, SMOOTH, sharpnessOf } from "./pace.ts";
import { betweenFrames, FILM_SHAPE, type Frame, inBoxOf, pictureBeside, sameCover, sameFrame, toward, viewOffset } from "./picture-frame.ts";
import { placedIn } from "./placed.ts";
import { type Cycle, cycleOf, movingParts, type Pose, posesAt, type ShownMotion } from "./poses.ts";
import { inSpareMoments } from "./spare-moments.ts";
import { createShades, SUN_ONLY } from "./shades.ts";
import { createStyles, type Styles } from "./styles/styles.ts";
import { loadModel } from "./load-model.ts";
import { indexParts, type PartIndex, type Piece } from "./part-index.ts";
import { createPartMaterials, type FoundMaterials } from "./part-materials.ts";
import { type FaceHit, faceAt, pick, prepareSome } from "./picking.ts";
import { type Direction, turnOf } from "./placement.ts";
import { createRaysView, type RaysModule, type RaysPicture, type RaysState, type RaysView } from "./rays-view.ts";
import { scenePhoto } from "./scenes.ts";

// The look of the first prototype: a soft studio room for reflections, one key light that casts a
// soft shadow on an invisible floor, a cooler fill light from the other side, and a camera that
// looks down at the model from the front right.
//
// The scene is the workspace's own frame: Z is up, and lengths are in metres. A module drawn with
// another axis up is turned once, at its root.

/** Up in every workspace. */
const UP = new Vector3(0, 0, 1);
/** How much bigger than they fit by themselves the motion arrows are drawn, for each size. */
const ARROW_SCALE: Record<ArrowSize, number> = { small: 0.5, medium: 0.7, large: 1 };
/** A slide or turn gets its arrow only when it carries its group at least this part of the machine's longest side: a long shuttle, not a stopper. */
const LONG = 0.1;
/** The turn that stands a module upright, by the axis its own drawing has up. */
const UPRIGHT: Record<Up, number> = { z: 0, y: Math.PI / 2 };

/** Where the camera starts, as a direction from the model's centre: front right, a little above. */
const CAMERA_FROM = new Vector3(2250, -3100, 1580).normalize();
const FIELD_OF_VIEW = 35;
/** How far down you can turn the camera yourself: just above the floor. */
const LOWEST = Math.PI * 0.495;
/** How long the camera takes to glide to a view, in seconds. */
const GLIDE_SECONDS = 0.45;
/** How long the camera takes to glide when Kinora moves it, not you: slower and calmer, so you can follow where it goes. */
const GENTLE_SECONDS = 0.9;
/** How wide the box is round the point a view looks at, in metres, for what is in the way of it when it looks at no parts. */
const LOOKED_AT = 0.05;
/** How long the camera rests before the view looks for what is in the way again, in milliseconds. */
const REST_MS = 200;
/** How long after the last change of size the picture is made at the new size, in milliseconds. Until then it is drawn at the old one, stretched. */
const SIZED_MS = 120;
/** How much bigger or smaller the picture must get, as a share of its pixels, before how sharp this computer can draw it is found again. */
const OTHER_SIZE = 0.25;
/** How often a second, small picture is drawn while the machine or its camera moves, in milliseconds: see `Stage.monitor`. */
const MONITOR_EVERY = 250;
/** How far in front of a camera drawn over the view the frame of what it sees stands, as a share of the machine's size, and how wide that frame may be on screen, in CSS pixels. */
const DRAWN_CAMERA = { share: 0.06, least: 44, most: 104 };
/** A camera drawn over the view shows in full from this share of the machine's size away from your eye, and not at all at half of it. */
const DRAWN_CLEAR = 0.3;
/** One piece of the model as a key: its mesh, and its copy for a mesh drawn many times. */
const pieceKey = ({ mesh, copy }: Piece) => `${mesh.id}:${copy ?? -1}`;
const sameList = (a: readonly string[], b: readonly string[]) => a === b || (a.length === b.length && a.every((one, at) => one === b[at]));
const sameHiding = (a: FilmHiding | null | undefined, b: FilmHiding | null | undefined) => a === b || (a != null && b != null && sameList(a.hides, b.hides) && sameList(a.shows, b.shows));
/**
 * How much less of the view a fitted part fills than the whole model does: about half the free part
 * of the stage, so the machine around it shows where it is, and a card on the right leaves it clear.
 */
const PART_ROOM = 1.8;
/**
 * The same for a tour's shot of some parts: closer, as nothing covers the stage while a tour plays
 * and the shot's own move adds room. A shot of the whole machine fills the view as the model does.
 */
const SHOT_PART_ROOM = 1.1;
/** How much less of the view the machine and a tour's cameras round it fill together, so the bars over the view hide none. */
const CAMERAS_ROOM = 1.3;
/** The least a tour's shot shows, as a share of the machine's size: a small part, such as a stopper, keeps the machine round it in the picture. */
const SHOT_LEAST = 0.22;
/**
 * The most a tour's shot of some parts shows across, as a share of the machine's size: a long part,
 * such as a belt, is framed round its middle, and the shot's move travels along the rest.
 */
const SHOT_MOST = 0.4;
/** How high over what it shows a tour's camera stands for a shot of some parts, in degrees: low, as a camera on the floor beside the machine. */
const SHOT_HEIGHT = 18;
/** The camera never stands closer than this to what it looks at, in metres, even for a part with no size. */
const CLOSEST = 0.001;
/**
 * The model's parts fill this share of the free width or height, whichever binds, when it first
 * shows. The rest is the margin that keeps it clear of the floating cards.
 */
const FILL = 0.88;
/** How far up and down the camera sees, as the tangent of that angle. */
const HALF_VIEW_TAN = Math.tan(((FIELD_OF_VIEW / 2) * Math.PI) / 180);
/** How far up and down the model may reach in the view, as the tangent of that angle. */
const VIEW_TAN = HALF_VIEW_TAN * FILL;
/** A card that leaves less than this many pixels free beside it leaves no room for the model. */
const LEAST_FREE = 200;
/** The fill light, cooler than the sun, with its colour from the design tokens. It stands across from the sun, lower. */
const FILL_LIGHT = { colour: stageLights.fill, height: 0.36 };
const SKY = { colour: stageLights.sky, ground: stageLights.ground, strength: 0.45, alone: 2 };
/** A slow turn by itself: one full turn takes 90 seconds. OrbitControls counts 1 as a turn in 60 seconds. */
const TURN_SPEED = 60 / 90;
/** The shadow shows a little stronger on a dark page, where a light one disappears. */
const SHADOW = { light: 0.28, dark: 0.5 };
/** How far out of focus the scene shows behind the machine, from 0 (sharp) to 1. Set by eye: the room is still read as a room, and no edge in it is as sharp as the machine's. */
const BACKDROP_BLUR = 0.35;

/**
 * The factory's haze, in metres from the camera: how far it stays clear, at least, and over how
 * much more it fades out. A big machine stays clear further.
 */
const FACTORY = { clear: 14, fade: 60 };

/**
 * How far under the floor's height each flat layer lies, in model radiuses, so each shows on the
 * ones under it: the grid on the shadow, the shadow on the round floor or the factory's floor.
 */
const UNDER = { grid: 0.0005, shadow: 0.001, disc: 0.002, factory: 0.003 };

/** Where the camera stands and what it looks at, in the scene. */
type Place = { target: Vector3; position: Vector3 };

/** Which pieces don't show, and where a copy stands that doesn't. */
type Shown = Pick<Hiding, "hides" | "placeOf">;

/**
 * The corners of every part's own box, each copy of a shared part too, in the scene. They hug the
 * model far closer than one box around it all, which leaves its corners empty on a long machine
 * seen at an angle. Only the parts that show, unless `all`: a hidden part counts where it stands.
 * With `drawnAt`, each part counts where it was drawn, wherever the cycle has it now.
 */
function partCorners(object: Object3D, hiding: Shown, all = false, drawnAt?: Moving["drawnAt"]): Vector3[] {
  object.updateWorldMatrix(true, true);
  const pieces: Piece[] = [];
  object.traverse((mesh) => {
    if (!(mesh instanceof Mesh)) return;
    if (!(mesh instanceof InstancedMesh)) pieces.push({ mesh });
    else for (let copy = 0; copy < mesh.count; copy++) pieces.push({ mesh, copy });
  });
  return pieceCorners(all ? pieces : pieces.filter((piece) => !hiding.hides(piece)), hiding, drawnAt);
}

/** The corners of each piece's own box in the scene, a hidden copy's where it stands, or where `drawnAt` says it was drawn. Its model's places must be up to date. */
function pieceCorners(pieces: Piece[], hiding: Shown, drawnAt?: Moving["drawnAt"]): Vector3[] {
  const corners: Vector3[] = [];
  const place = new Matrix4();
  for (const piece of pieces) {
    const { mesh, copy } = piece;
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    const { min, max } = mesh.geometry.boundingBox!;
    const drawn = drawnAt?.(piece);
    if (drawn) place.multiplyMatrices(copy === undefined ? mesh.parent!.matrixWorld : mesh.matrixWorld, drawn);
    else if (copy !== undefined && mesh instanceof InstancedMesh) hiding.placeOf(mesh, copy, place).premultiply(mesh.matrixWorld);
    else place.copy(mesh.matrixWorld);
    for (const x of [min.x, max.x]) for (const y of [min.y, max.y]) for (const z of [min.z, max.z]) corners.push(new Vector3(x, y, z).applyMatrix4(place));
  }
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
 * `style` is the one it is drawn in, which is always shaded in the plain picture, whichever was asked for.
 */
export type Drawn = { level: Level; lowered: boolean; plain: boolean; style: LiveStyle };

/** A press that moves the pointer by more than this many pixels is a drag, not a click. */
const CLICK_WITHIN = 4;
/** How long a finger stays down, in milliseconds, before the press opens the menu. */
const LONG_PRESS = 500;

/** How often the cost is reported, in ms. */
const COST_EVERY = 500;

/**
 * What Kinora looks at, for the parts in front of it to turn see-through: parts by path, or a space
 * from corner `low` to corner `high`, in metres, in the machine's own frame (as `fitBox` takes it).
 * Or `glass`: exactly these parts turn see-through, wherever the camera is, such as the parts the
 * engineer accepted for a step while it plays.
 */
export type SeeTarget = { paths: readonly string[] } | { low: readonly number[]; high: readonly number[] };

/**
 * A face you clicked, in the drawing's own frame: its `normal`, of length 1 and facing you, the point
 * `at` where you clicked it, and the `middle` of the flat face around that point, both in mm.
 */
export type DrawnFace = { normal: Vec3; at: Vec3; middle: Vec3 };
type Vec3 = [number, number, number];

/** What hears a face being picked: the pick itself, whether a face can be picked, and which face the pointer is over. */
export type FaceWatch = { pick: (face: FaceHit) => void; fits: (face: FaceHit) => boolean; hover?: (fits: boolean | null) => void };

/** How big a sub-assembly may be, in metres, for a walker to walk into it as one thing: a gate, a stand or a cabinet, and not a whole line. */
const THING = 3;
/** How far from the machine's middle you can still point at the floor, in radiuses of the machine. */
const FLOOR_REACH = 12;

/** A handle you hold and drag: `move` follows the pointer, as `raycaster` points through it. */
type Drag = { move(raycaster: Raycaster): void };

/** A handle on the stage, such as the factory's or the cut's: the drag it starts when `raycaster` points at it, else undefined. */
type Handle = (raycaster: Raycaster) => Drag | undefined;

/** One picture of a film: how long after the one before it is, in seconds, where the cycle stands, and where the camera does. */
export type FilmPicture = { after: number; playhead: number; pose: CameraPose };

/** The stage while it films: it draws only the pictures asked for, on a clock of their own, so a slow computer makes the same film. */
export type Film = {
  /** Holds the picture drawn last, see-through beside the machine, until the task that drew it ends. */
  canvas: HTMLCanvasElement;
  draw(picture: FilmPicture): void;
  /** Poses the machine and camera for `picture` without drawing in WebGL, and gives what the ray tracer needs for it. */
  pose(picture: FilmPicture, width: number, height: number): RaysPicture | null;
  /** Gives the stage back as it was. The camera stays where the film left it. */
  end(): void;
};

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
  /** Draws in another style, at once: the machine, the camera and everything on the stage stay as they are. The plain picture stays shaded. */
  setStyle(style: VisualStyle): void;
  /**
   * Lays a ray traced picture over the machine each time the view rests, with the ray tracer that `load` brings, or stops
   * that with nothing. `tell` hears what it is doing. Only over the realistic style, which shows while the view moves.
   */
  setRays(load?: () => Promise<RaysModule>, tell?: (state: RaysState) => void): void;
  /** The ray traced picture that shows, as a PNG file, or null while none does. */
  saveRays(): Promise<Blob | null>;
  /**
   * Tells `listener` how the picture is drawn, each time that changes. Until it is called with nothing.
   */
  watchLevel(listener?: (drawn: Drawn) => void): void;
  /**
   * Marks the parts at `paths` as selected, or whole sub-assemblies, and takes the mark off every
   * other. A path the model doesn't have marks nothing, and is kept:
   * the next model shown may have it. A hidden part is never marked.
   */
  setSelected(paths: readonly string[]): void;
  /**
   * Marks the parts at `paths` too, with the same mark as the selection, such as the parts of one
   * moving group. Kept for the next model shown, like the selection. A hidden part is never marked.
   */
  setMarked(paths: readonly string[]): void;
  /**
   * Hides the parts at `paths`, with every part inside a sub-assembly among them, and shows every
   * other. A hidden part is not drawn, casts no shadow, lets a click through and is left out when
   * the view frames the model. The floor stays under the whole machine. Kept for the next model
   * shown, like the selection. With `gone`, the machine is as big as the parts that show, as in a file
   * the others are not in: the floor, the factory, the light and the turning keep to those.
   */
  setHidden(paths: readonly string[], gone?: boolean): void;
  /** Leaves out what a film leaves out, in place of the parts of `setHidden`, until it is told null. */
  setFilmHiding(hiding: FilmHiding | null): void;
  /** Runs `run`, which looks along a film or draws a small picture of it, with only what `hiding` leaves out hidden. Nothing changes on screen. */
  hiddenAs<T>(hiding: FilmHiding, run: () => T): T;
  /**
   * Draws the parts in the materials someone chose. What they leave out, the CAD colour decides.
   * The plain picture keeps every finish matt.
   */
  setMaterials(materials: Materials): void;
  /**
   * Tells `listener` the CAD colours of the machine and of the selected parts, each time a model
   * shows or the selection changes. Until it is called with nothing.
   */
  watchMaterials(listener?: (found: FoundMaterials) => void): void;
  /**
   * Tells `listener` how big each part is, in metres (the longest side of its own box), each time a
   * model shows. Until it is called with nothing.
   */
  watchSizes(listener?: (sizes: ReadonlyMap<string, number>) => void): void;
  /**
   * Tells `listener` each time you click the model without dragging: the path of the part under
   * the pointer, or null for a click beside the machine. Until it is called with nothing.
   */
  watchPick(listener?: (path: string | null, adds: boolean) => void): void;
  /**
   * Tells `listener` each time you right-click the model without dragging, or press it long with a
   * finger: the path of the part under the pointer, or null beside the machine, and where the
   * pointer is on the page. While it listens, the
   * browser's own menu stays shut on the 3D view. A right-drag still moves the camera. Until it is
   * called with nothing.
   */
  watchMenu(listener?: (path: string | null, at: { x: number; y: number }) => void): void;
  /**
   * Stands the floor, its shadow, the grid and the factory at `height` in the scene, in metres, or
   * at the model's lowest point for null. The camera stays where it is.
   */
  setGround(height: number | null): void;
  /**
   * While `watch` is given, a click on the model without dragging picks a face instead of a part,
   * such as the one the machine stands on: it tells `watch.pick` the face under the pointer, its
   * height and its normal in the scene. A click beside the machine tells nothing. Before the click, a
   * marker lies on the face under the pointer, lime where `watch.fits` says the face can be picked
   * and grey where it can't, with a "not allowed" pointer; `watch.hover` hears which, or null off
   * the model. A pick makes the marker pulse once. Until it is called with nothing.
   */
  watchFacePick(watch?: FaceWatch): void;
  /**
   * What stands around the machine. With `scene`, the scene that lights it shows behind it too, out
   * of focus; otherwise the canvas is see-through there. The plain picture has no scene, so it stays
   * see-through. `floor` is a round floor under the machine, or none. With `factory`, a factory hall
   * built in 3D stands around the machine in place of both, at real size, laid out so.
   */
  setBackdrop(backdrop: StageBackdrop): void;
  /** Shows or hides the round handles on the factory's floor that you drag to move its racks. */
  setFactoryHandles(on: boolean): void;
  /**
   * Tells `listener` the factory's new space around the machine, in metres, each time a handle you
   * drag moves the racks. The racks move at once. Until it is called with nothing.
   */
  watchFactorySpace(listener?: (space: number) => void): void;
  /** Shows or hides the floor grid under the model. */
  setGrid(on: boolean): void;
  /**
   * Shows the arrows of the cycle that plays at `size`, or hides them for null: blue chevrons that
   * ride along each belt as it runs, and an arrow along each long slide or turn while it moves.
   * Drawn from the motion, never by hand.
   */
  setArrows(size: ArrowSize | null): void;
  /** The builder's choice of which belts and groups always or never show their arrow. Those not named follow the rule. */
  setArrowChoices(choices: ArrowChoices): void;
  /**
   * Cuts the machine at `cut`, in its own frame, or takes the cut away for null. Every part's
   * material is clipped, and the inside of what is cut shows in the cut's colour. A handle on the
   * cut drags it along its normal.
   */
  setCut(cut: SectionCut | null): void;
  /** Shows the cut's handle, while you set the cut, or hides it, for a clean picture of a cut you kept. */
  setCutHandle(on: boolean): void;
  /**
   * Builds the shaders a cut needs beside the page, such as while you pick a face for it, so the cut
   * then shows without holding the page. They stay built until the model goes.
   */
  prepareCut(): void;
  /** Tells `listener` each time the cut changes on the stage itself: you drag its handle, or go to a view. */
  watchCut(listener?: (cut: SectionCut | null) => void): void;
  /** The cut along `face`, a face you clicked while picking one: it keeps the part the face is on. Null while no model shows. */
  cutAlong(face: FaceHit): SectionCut | null;
  /** `face`, a face you clicked while picking one, in the drawing's own frame. Null while no model shows. */
  faceAsDrawn(face: FaceHit): DrawnFace | null;
  /** The box around the parts at `paths` as drawn, in mm in the drawing's frame: the same wherever the cycle has them now, and hidden or not. Null when none of them draws. */
  measure(paths: readonly string[]): DrawnBox | null;
  /** Shows or hides the name tags of the cycle's belts, slides and turns, and its stations. */
  setLabels(on: boolean): void;
  /**
   * Lets you turn the camera below the floor, to look at the machine from under it. Off, you turn
   * down to just above the floor, and only a view from below, such as Bottom, goes under it.
   */
  setBelowFloor(on: boolean): void;
  /**
   * Tells `listener` how big the floor plan is that the floor, the grid and the factory stand around,
   * in metres along X and Y: the model's box as it stands now, turned to its front. Each time that
   * changes, and at once. Until it is called with nothing.
   */
  watchFootprint(listener?: (size: [x: number, y: number]) => void): void;
  /**
   * Tells `listener` how wide the smallest squares of the floor grid are that you can see, in
   * metres, each time that changes. Null while no grid shows. Until it is called with nothing.
   */
  watchSquare(listener?: (metres: number | null) => void): void;
  /**
   * Says how the model stands: which axis of its own drawing is up, and which side of it is the
   * front. The model is stood upright, turned so that its front faces the workspace's front (-Y),
   * and framed again.
   */
  setPlacement(up: Up, front: Side): void;
  /** The direction from the model toward the camera, in the scene, of length 1. */
  cameraFrom(): Direction;
  /** Frames the whole model again from the starting side, after you turned, moved or zoomed it. The camera glides there. */
  resetView(): void;
  /** Like `resetView`, and takes a section cut away too: the machine as it opened. */
  showWhole(): void;
  /** Frames the whole model from the side the camera looks from now. */
  fitView(): void;
  /** Frames the whole model from `side`. From below, the camera may stay under the floor until you turn it back above. */
  viewFrom(side: ViewSide): void;
  /**
   * Where the camera stands and what it looks at, in the machine's own frame, so the pose stays on
   * the machine when its placement changes, with the cut, if there is one. Where it is going while it
   * glides. Null while no model shows.
   */
  pose(): CutPose | null;
  /**
   * The view now, for `goTo` to come back to later. It is `pose`, but in Camera view, and after your hand took the
   * camera there, from as far off as shows the machine as big in the free part of the box.
   */
  viewNow(): CutPose | null;
  /**
   * Glides the camera to `pose`, or jumps there for someone who asked for less motion. From below
   * the floor it may stay there, as the bottom view does. Afterwards the camera is yours. A pose
   * with `parts` frames the pieces of them that show, from the side it looks from, as `fitParts`
   * does; when none of them shows, the camera goes to the pose itself. The machine is cut as the pose
   * says: at its cut, or not at all.
   */
  goTo(pose: ViewPose): void;
  /**
   * Frames the part at `path`, or every part under a sub-assembly, from the side the camera looks
   * from now: it glides there, and the camera is yours. Only the pieces that show count. When none
   * show, it frames the whole model, as `fitView` does.
   */
  fitPart(path: string): void;
  /**
   * Where a view of the parts at `paths` stands the camera, looking from `from`: a direction in the
   * machine's own frame, such as [1, -1, 1]. It frames the pieces of them that show, as `fitParts`
   * would from there, in the machine's own frame as `pose` gives it. With `cuts`, the view cuts the
   * machine through the middle of those pieces, square to `from`. No `paths` frame the whole machine.
   * Moves nothing. Null while no model shows, or when none of the parts shows.
   */
  viewOf(paths: readonly string[], from: readonly [number, number, number], cuts?: boolean): CutPose | null;
  /**
   * Views of the whole machine from each of `sides`, as `viewOf` gives them, for a page that asks again as its box changes size:
   * the machine is looked at once, as it stands now, and each call of what this gives back only fits it in the free part as that is then.
   * Null while no model shows.
   */
  viewsOfAll(sides: readonly (readonly [number, number, number])[]): (() => CameraPose[]) | null;
  /**
   * Where a tour's shot of the parts at `paths` stands the camera, looking from `from`, as `viewOf`
   * does, but framed in the whole box, as nothing covers the machine while a tour plays. It frames
   * the parts where they stand at each of the cycle's `seconds`, so a part that travels stays in the
   * picture all the way. No `paths` frame the whole machine. With `picture`, a shape such as
   * `FILM_SHAPE`, it is framed for a picture of that shape instead. Moves nothing. Null while no model
   * shows, or when none of the parts shows.
   */
  shotOf(paths: readonly string[], from: readonly [number, number, number], seconds?: readonly number[], picture?: number): CameraPose | null;
  /** As `shotOf`, from each of `sides`: the machine is measured once for all of them. */
  shotsOf(paths: readonly string[], sides: readonly (readonly [number, number, number])[], seconds?: readonly number[]): (CameraPose | null)[];
  /**
   * Holds the camera at `pose` until the next call, for a tour that moves it each frame: no glide and
   * no turning by hand, and the picture fills the whole box, or
   * its free part `beside` the cards. Null glides it back to the view it had before.
   *
   * With `frame`, a rectangle of the box, the picture fills that instead: the frame shows exactly what a
   * box of its shape would, and the scene goes on round it. The camera glides there the first time. Now your hand can take it too: turn, move or zoom the
   * view, or ask for another one, such as Fit, and the camera is yours from where it stands, with its
   * picture where it was. `watchTaken` hears it.
   */
  steer(pose: CameraPose | null, frame?: Frame | "beside"): void;
  /** Tells `listener` each time your hand takes the camera out of the frame `steer` held it in. Until it is called with nothing. */
  watchTaken(listener?: () => void): void;
  /**
   * Calls `listener` in each frame of the screen, once the cycle and the camera stand where this frame
   * draws them, with the seconds since the last one. What it does then, such as `steer`, shows in the
   * same picture. Not while a film is drawn. Gives a way to stop.
   */
  eachFrame(listener: (seconds: number) => void): () => void;
  /**
   * Keeps in `canvas` what a camera at `pose` sees, in the canvas's own shape: a small second picture.
   * Say the pose again whenever it moves, such as in `eachFrame`. It is drawn once things rest, and
   * while they move at most four times a second, or not at all once the view lowered its quality because
   * it was slow, or on a computer without a graphics chip. Marks and handles don't show in it. A null
   * pose keeps the last picture; a null canvas ends it. It leaves out what the film's `hiding` leaves out,
   * and what is hidden on the stage when you name none.
   */
  monitor(canvas: HTMLCanvasElement | null, pose?: CameraPose | null, hiding?: FilmHiding): void;
  /** How to draw a camera that stands at `pose` over the view. Null when it stands behind your eye or right at it. */
  cameraOnScreen(pose: CameraPose): DrawnCamera | null;
  /** Where `points`, in metres in the machine's own frame, fall on the box, in CSS pixels from its top left: null for one behind the camera. */
  onScreen(points: readonly (readonly number[])[]): ({ x: number; y: number } | null)[];
  /** The point of the floor under `at`, a place on the page in CSS pixels, in metres in the machine's own frame. Null over the horizon, or so far off that a pixel is a long way. */
  floorAt(at: { x: number; y: number }): [number, number, number] | null;
  /** The point of the floor right under `point`, or over it, both in metres in the machine's own frame. Null while no model shows. */
  floorUnder(point: readonly number[]): [number, number, number] | null;
  /**
   * Glides back until all of `points`, in metres in the machine's own frame, show in what `beside`, in CSS pixels
   * off each side of the box, leaves free, from the side the camera looks from now. Stays where it is when
   * they show there already.
   */
  showPoints(points: readonly (readonly number[])[], beside: { left: number; right: number; top: number; bottom: number }): void;
  /** The middle of the pieces of the parts at `paths` that show, where they stand now, in the machine's own frame. Null when none shows. */
  middleOf(paths: readonly string[]): [number, number, number] | null;
  /**
   * A small picture for each of `shots`: the machine seen from its pose, with the cycle at its
   * `at` seconds, `width` CSS pixels wide and as tall as the box is for its width, as a PNG data
   * address. The view on screen stays as it was. None while no model shows. Both formats keep what is
   * see-through beside the machine: a WebP is a tenth of the size, for pictures you keep many of.
   */
  snapshots(shots: readonly { pose: CameraPose; at: number }[], width: number, format?: "image/png" | "image/webp"): string[];
  /** Draws one shot directly to a Blob (no base64 data-URL round-trip), once the scene shows. Null when that can't be read, or the graphics chip is away. */
  snapshotBlob(shot: { pose: CameraPose; at: number }, width: number, format?: "image/png" | "image/webp"): Promise<Blob | null>;
  /**
   * A small picture of a shot, in the film's shape: the machine seen from `pose`, with the cycle at `at`
   * seconds and the parts at `glass` see-through, `width` CSS pixels wide, as a PNG data
   * address. Marks, handles and a cut don't show in it. The view on screen stays as it was. None while no model shows.
   */
  shotPicture(shot: { pose: CameraPose; at: number; glass?: readonly string[] | null }, width: number): string | undefined;
  /**
   * Films with pictures of `width` by `height` pixels, in the shape of the box, until the film ends.
   * Meanwhile the box shows the picture drawn last, and nothing moves by itself. With `webgl: false`,
   * keeps the WebGL canvas at its preview size so a 4K ray traced film never allocates a 4K WebGL buffer.
   * Null while no model shows.
   */
  film(width: number, height: number, options?: { webgl?: boolean }): Film | null;
  /**
   * Frames the parts at `paths` together, as `fitPart` frames one. `gentle` is for Kinora moving the
   * camera: it glides twice as long, easing in and out, so you can follow where it goes.
   */
  fitParts(paths: readonly string[], gentle?: boolean): void;
  /**
   * Steps back until the whole machine and the cameras at `poses` show in the free part of the box, with
   * `area` of each side under bars and cards. Moves nothing, and says false, when they show already.
   */
  fitCameras(poses: readonly CameraPose[], area: { left: number; right: number; top: number; bottom: number }): boolean;
  /**
   * Frames a space of the machine from the side the camera looks from now, as `fitPart` frames a
   * part: the box from corner `low` to corner `high`, in metres, in the machine's own frame (the
   * axes of its drawing, as `pose` uses them). `gentle` as for `fitParts`. With `from`, a direction
   * in the machine's own frame, it frames the space from that side instead.
   */
  fitBox(low: readonly number[], high: readonly number[], gentle?: boolean, from?: readonly [number, number, number]): void;
  /**
   * Tells `listener` which way the camera faces with the next picture, and again each time the camera
   * turns: its right, up and back directions in the scene, three numbers each. For a view cube. Until
   * it is called with nothing.
   */
  watchView(listener?: (axes: number[]) => void): void;
  /**
   * Turns the model slowly around its upright axis, by itself, while `on`. Says whether it turns:
   * never for a person who asked for less motion, and never where the browser draws 3D without a
   * graphics chip, because drawing every frame there keeps the whole processor busy.
   */
  setTurning(on: boolean): boolean;
  /**
   * Says how many pixels of the box's left, right and bottom sides lie under cards, such as the
   * timeline under the view. The model is framed in the free part between them, and glides there
   * when a card changes. Once you moved the camera yourself it stays put, until `resetView`.
   */
  setCovered(left: number, right?: number, bottom?: number): void;
  /**
   * Draws every part between the camera and `target` see-through, as faint grey glass, so you see
   * what is looked at even inside the machine. It looks once the camera rests, and again each time
   * the camera rests after it moved. Never what is looked at, the selected or marked parts, or a
   * hidden part. At most 40 parts, the closest to the target first. A click goes through the glass,
   * and Fit and Reset view still frame those parts. A click on the stage, or null, makes them solid.
   */
  seeThrough(target: SeeTarget | null): void;
  /**
   * Draws the parts at `paths` see-through, such as those a step names while it plays, in place of
   * what `seeThrough` looks at. A click on the stage leaves them. With null, `seeThrough`'s target
   * shows again. `from` names who asks, a step by default or the tour: each keeps its own parts,
   * and all of them show together.
   */
  setGlass(paths: readonly string[] | null, from?: string): void;
  /**
   * The parts in the way of each of `views`, all together, at most 40: from where its
   * `pose` stands, with the cycle at `at` seconds, every part between the camera and the parts at
   * `paths`, or what the pose looks at when none of them shows. Never those parts, a marked one, or a
   * hidden one. Nothing changes on screen.
   */
  inTheWayOf(views: readonly { pose: CameraPose; at: number; paths: readonly string[] }[]): string[];
  /**
   * Whether a camera that goes through `poses`, with the cycle at `at` seconds, flies past a part so
   * close that it sweeps across the picture, or goes through one. Hidden parts never count. Nothing
   * changes on screen.
   */
  fliesPast(poses: readonly CameraPose[], at: number): boolean;
  /**
   * What a person `tall` metres high walks into who goes through `places` on the floor, in metres in the
   * machine's own frame, with the cycle at `at` seconds: each with the number of the first place where they
   * do. A thing is a whole sub-assembly of up to 3 metres, such as a gate, and else the part itself. One
   * that holds a part of `apart` is no thing: its parts count one by one. What they would step over
   * never counts, nor does a hidden part. Nothing changes on screen.
   */
  walksInto(places: readonly (readonly number[])[], tall: number, at: number, apart?: readonly string[]): { path: string; near: number }[];
  /**
   * The first of `ways`, by its number, whose camera has the parts at `paths` in sight, with the cycle at
   * `at` seconds: hardly anything stands in front of them in any of its poses, and no part sweeps across
   * the picture. Else the one where the least does. `glass` are the parts that still stand in front of
   * them there, such as a fence, at most 40, and those that touch them too when they close them in, as a
   * housing does, unless `open`: a belt's own frame always does. Never a part at `moving`, or inside one.
   * Hidden parts are never in the way. Nothing changes on screen.
   */
  clearWay(ways: readonly (readonly CameraPose[])[], at: number, looked: { paths: readonly string[]; open: boolean }, moving: readonly string[]): { way: number; glass: string[] };
  /** Tells `listener` the paths of the parts drawn see-through, each time they change. Until it is called with nothing. */
  watchSeeThrough(listener?: (paths: readonly string[]) => void): void;
  /**
   * The machine's cycle to play, or null: every part goes back where the drawing shows it. `of`
   * names whose cycle it is, such as a module and its revision. A new cycle of the same one and the
   * same proposal, such as after an edit, keeps the playhead where it is and goes on playing;
   * another one starts from the beginning, stopped.
   */
  setMotion(motion: ShownMotion | null, of?: string): void;
  /** Puts the cycle at `seconds` from its start, and the machine where it is then. It keeps playing if it played, unless that is at or past where `play` was to stop. */
  setPlayhead(seconds: number): void;
  /**
   * Plays the cycle from the playhead, `speed` times as fast as real time. At the end it starts
   * again when `loop`, or else stops. With `until`, it stops there, such as at the end of a step.
   */
  play(speed: number, loop: boolean, until?: number): void;
  /** Stops playing, with the machine where it is. */
  pause(): void;
  /**
   * Tells `listener` the playhead, in seconds, whether it plays, how many groups stand away from
   * where the drawing shows them, and how many carried things are part see-through on their way out
   * or in, each frame it moves. Until it is called with nothing.
   */
  watchPlayhead(listener?: (seconds: number, playing: boolean, moved: number, fading: number) => void): void;
  /**
   * Tells `listener` the middle and the box of each group of the cycle as drawn, in mm in the drawing's frame,
   * each time the model or the parts of the cycle's groups and belts change. Until it is called with nothing.
   */
  watchMiddles(listener?: (middles: ReadonlyMap<string, Vector3>, boxes: ReadonlyMap<string, DrawnBox>) => void): void;
  /** Shows which way and how far a step moves its group, as an arrow on it, or nothing. */
  setArrow(arrow: MoveArrow | null): void;
  /** Stands numbered pins on parts, such as those a chat points at: each on top of its parts, where they are now. */
  setPins(pins: readonly Pin[]): void;
  dispose(): void;
};

type Point = { x: number; y: number };

/**
 * A camera as it is drawn over the view: where it stands, what it looks at, and the corners of a frame
 * in front of it that shows what it sees, from its top left round. All in CSS pixels from the box's top
 * left. `clear` is how much of it to show, from 0 to 1: less and less as your eye comes to it.
 */
export type DrawnCamera = { at: Point; target: Point | null; corners: Point[]; clear: number };

/** A second, small picture: where it is drawn, its camera, and when what it shows last changed and it was last drawn, in milliseconds. */
type Mirror = { picture: CanvasRenderingContext2D; pose: CameraPose | null; hiding?: FilmHiding; changed: number; drawn: number };

/** What stands around the machine: see `Stage.setBackdrop`. */
export type StageBackdrop = { scene: boolean; floor: Floor | null; factory: FactoryLayout | null; /** The colour of the paper behind a ray traced machine, for a background that is no place. */ paper?: string };

/**
 * A 3D stage in `container`: a see-through canvas, so the page's own stage shows behind the
 * model. You can turn the model, move it and zoom, never look from below the floor. It draws
 * only while something changes.
 */
/**
 * The name tags of a cycle: each belt and each slide or turn on its parts, and each station on its
 * point. A pulley that turns with its belt has none, nor has a carried thing: there are many of them.
 */
function labelsOf(motion: PlayedMotion): Label[] {
  const movers = motion.groups.flatMap((group) => (group.kind === "carried" || (group.kind === "turn" && group.drivenBy) ? [] : [{ text: group.name, paths: group.parts }]));
  return [...motion.belts.map((belt) => ({ text: belt.name, paths: belt.parts })), ...movers, ...motion.stations.map((station) => ({ text: station.name, paths: [], at: station.at }))];
}

export function createStage(container: HTMLElement, dark: boolean): Stage {
  const plain = withoutChip();
  const looks = createPartMaterials(plain);
  let materials: Materials = {};
  const renderer = new WebGLRenderer({ antialias: !plain, alpha: true });
  /** The screen's own pixels for each CSS pixel, never more than 2: a phone with 3 would draw twice as much for little. */
  const screenPixels = Math.min(devicePixelRatio, 2);
  renderer.setPixelRatio(screenPixels);
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.shadowMap.enabled = !plain;
  // A cut clips the model's materials only, never the floor, the grid or the factory.
  renderer.localClippingEnabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  softenShadows();
  // The shadow is drawn again only for a picture where something changed: see `glowed`.
  renderer.shadowMap.autoUpdate = false;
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
  /** The colour of the paper behind a ray traced machine. */
  let paper = "#ffffff";
  /** Where the sun stands, as a direction from the model's centre. */
  const sunFrom = new Vector3(1, -1.4, 2.4).normalize();
  /** Where the fill light stands: across from the sun, low. */
  const fillFrom = new Vector3();
  // With no room to reflect, the sky gives the light the room would have.
  const sky = new HemisphereLight(SKY.colour, SKY.ground, plain ? SKY.alone : SKY.strength);
  sky.position.copy(UP);
  /**
   * Holds the model, turned so that its own up axis is the workspace's, then around that axis so
   * that its front is the workspace's: the turn around X first, then the one around Z.
   */
  const upright = new Group();
  upright.rotation.order = "ZYX";
  scene.add(sky, upright);
  const key = new DirectionalLight(stageLights.key);
  key.castShadow = !plain;
  key.shadow.radius = 4;
  // The sun sees what everyone does, and the shades that cast the shadow while a cycle plays.
  key.shadow.camera.layers.enable(SUN_ONLY);
  const fill = new DirectionalLight(FILL_LIGHT.colour);
  const { mesh: floor, material: floorShadow } = createShadowFloor(dark ? SHADOW.dark : SHADOW.light);
  const grid = createFloorGrid(dark);
  let gridOn = false;
  /** Whether what is drawn over the machine, and the outline, is light on dark. */
  let darkNow = dark;
  let tellSquare: ((metres: number | null) => void) | undefined;
  /** The square size last told, so it is told only when it changes. */
  let square: number | null = null;
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const marks = createMarks();
  // Someone who asked for less motion sees parts turn see-through at once.
  const glass = createSeeThrough(still ? 0 : undefined);
  const farShapes = createFarShapes();
  const shades = createShades();
  upright.add(shades.group);
  /** The model on the stage as it stood when it loaded, for the far shapes of the one that takes its place. */
  let standing: Standing | undefined;
  /** The see-through parts of a small picture, while it is drawn: see `Stage.shotPicture`. */
  const pictureGlass = createSeeThrough(0);
  const fading = createFading();
  const faceMarker = createFaceMarker();
  const moveArrow = createMoveArrow();
  const pins = createPins();
  pins.setDark(dark);
  const labels = createLabels();
  labels.setDark(dark);
  // The pins and labels lie over the picture, in the box: it must be the thing they are placed in.
  if (getComputedStyle(container).position === "static") container.style.position = "relative";
  container.append(labels.layer, pins.layer);
  const motionArrows = createMotionArrows();
  const cut = createCut();
  cut.setDark(dark);
  let tellCut: ((cut: SectionCut | null) => void) | undefined;
  /** Where the machine stood when the cut was last placed. */
  const cutPlacedAt = new Matrix4();
  /** How big the arrows are drawn, as `ARROW_SCALE` says, or null while they are off. */
  let arrowScale: number | null = null;
  let arrowChoices: ArrowChoices = {};
  /** When each belt that stops between runs runs in the cycle, in seconds: its chevrons flow only then. */
  let beltRuns = new Map<string, { start: number; end: number }[]>();
  /** Seconds since the chevrons last flowed while the cycle stands. */
  let idle = 0;
  let labelsOn = false;
  /** The drawing's up, in its own frame, as the placement says: belts' tops are heights along it. */
  const drawnUp = new Vector3(0, 0, 1);
  /** The chosen step's move, drawn as an arrow once the model and the cycle are both there. */
  let arrowFor: MoveArrow | null = null;
  /** Where the model stood when the pins were last placed. */
  const pinsAt = new Matrix4();
  /** The face marker moved or changed: one more picture, with no new shadow. */
  let marked = false;
  const disc = createFloorDisc();
  const factory = createFactory();
  /** The air of the factory: the far end of the hall fades into it. Only while the factory shows. */
  const haze = new Fog(factory.haze, 1, 2);
  /** The factory's layout while it shows. */
  let laidOut: FactoryLayout | null = null;
  let tellSpace: ((space: number) => void) | undefined;
  /** The drag of the handle you hold, if any. */
  let held: Drag | undefined;
  /** The pointer that holds it. */
  let heldBy: number | undefined;
  /** How far the camera must see to take in the whole machine from as far as you can zoom. */
  let ownReach = 100;
  /** How far you can zoom out from the machine, outside the factory. */
  let farthest = 10;
  scene.add(key, key.target, fill, disc.mesh, floor, grid.mesh, marks.group, glass.group, pictureGlass.group, fading.group, faceMarker.group, moveArrow.group, motionArrows.group, cut.handle, factory.group);

  const camera = new PerspectiveCamera(FIELD_OF_VIEW, 1, 0.01, 100);
  // Before the controls are made: they turn the camera around whatever is up at that moment.
  camera.up.copy(UP);
  /** The camera of the second, small picture, and of a camera drawn over the view. */
  const lens = new PerspectiveCamera(FIELD_OF_VIEW);
  lens.up.copy(UP);
  /** The second picture, if someone asked for one: see `monitor`. */
  let mirror: Mirror | undefined;
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = LOWEST;
  /** Whether you may turn the camera below the floor yourself. */
  let belowFloor = false;
  controls.autoRotateSpeed = TURN_SPEED;
  /** Once you turn, move or zoom the model, the camera is yours: only a new model or a view frames it again. */
  let yours = false;
  /** The side the model is framed from, while the camera is not yours: the starting side, or the one a view chose. */
  const facing = CAMERA_FROM.clone();
  /** What the camera sees of the parts from `facing`, found once per side. */
  let facingSeen: Seen | undefined;
  /** The camera on its way to a view: where it set out from, where it goes, and how far it got, from 0 to 1. */
  let glide: { from: Place; to: Place; done: number; seconds: number } | undefined;
  controls.addEventListener("start", () => {
    yours = true;
    glide = undefined;
    grabbed = turning = true;
    sharpen();
  });
  controls.addEventListener("end", () => {
    grabbed = false;
  });
  /** A drag coasts on for a moment after you let go. With easing off the controls finish it at once. */
  const endCoast = () => {
    controls.enableDamping = false;
    controls.update();
    controls.enableDamping = true;
  };
  /** A tour holds the camera: `steer` places it each frame, and the controls keep still. */
  let steering = false;
  /** The rectangle of the box the picture fills instead of the free part: the one `steer` was given, also after your hand took the camera, until the view is framed again. */
  let framed: Frame | null = null;
  /** The camera on its way into the frame, from where it stood and the rectangle its picture filled then, and how far it got, from 0 to 1. */
  let arriving: { from: Place; picture: Frame; done: number } | undefined;
  /** The picture on its way from a frame back to the free part, and how far it got. */
  let widening: { from: Frame; done: number } | undefined;
  /** The view before `steer` held the camera in a frame: where it stood, how high its picture was in the box, and whether it was yours. */
  let viewBefore: { place: Place; high: number; yours: boolean } | undefined;
  /** Where `steer` placed the camera last. */
  const steered: Place = { target: new Vector3(), position: new Vector3() };
  let tellTaken: (() => void) | undefined;
  const frameListeners = new Set<(seconds: number) => void>();
  let tellView: ((axes: number[]) => void) | undefined;
  /**
   * Which way the camera faced when the view was last told, so it is told only when the camera
   * turns. The controls shift it by a rounding error in every frame, which is no turn.
   */
  let toldView: number[] = [];
  let tellFootprint: ((size: [number, number]) => void) | undefined;
  /** The floor plan the floor and the factory were last placed around, so it is told only when it changes. */
  let footprint: [number, number] | undefined;

  /** Once the model has turned by itself, it is framed to fit from every side, so no turn cuts it off. */
  let roomToTurn = false;

  let model: Object3D | undefined;
  /** Which pieces of the model belong to which part. */
  let parts: PartIndex | undefined;
  let selected: readonly string[] = [];
  let alsoMarked: readonly string[] = [];
  const hiding = createHiding();
  const moving = createMoving();
  /** A number for each cycle worked out, so what is drawn from one is never taken for another's. */
  const cycleNumbers = new WeakMap<object, number>();
  let cyclesMade = 0;
  const cycleNumber = (worked: object) => {
    let number = cycleNumbers.get(worked);
    if (number === undefined) cycleNumbers.set(worked, (number = ++cyclesMade));
    return number;
  };
  /** The cycle that plays, worked out once, with the parts of each moving group and their middles as drawn, in mm. */
  let cycle: (Cycle & { paths: Map<string, readonly string[]>; middles: Map<string, Vector3>; copyOf: Map<string, string>; beltBoxes: Map<string, DrawnBox> }) | null = null;
  /** Whose cycle plays, as `setMotion` named it. */
  let cycleOfWhom: string | undefined;
  /** The groups' boxes and middles as drawn, measured once per model and per set of moving parts. */
  let measured: { model: Object3D; parts: string; middles: Map<string, Vector3>; boxes: Map<string, DrawnBox>; beltBoxes: Map<string, DrawnBox> } | undefined;
  /** Whether a marked part moves in the cycle: worked out again when the marks or the moving parts change, and only while something is marked. */
  let marksMove: boolean | undefined;

  let playhead = 0;
  let playing: { speed: number; loop: boolean; until?: number } | null = null;
  let tellMiddles: ((middles: ReadonlyMap<string, Vector3>, boxes: ReadonlyMap<string, DrawnBox>) => void) | undefined;
  let tellPlayhead: ((seconds: number, playing: boolean, moved: number, fading: number) => void) | undefined;
  /** How many groups stand away from where the drawing shows them. */
  let movedGroups = 0;
  /** How many carried things are part see-through. */
  let fadingGroups = 0;
  /** The carried things that show less than in full, by id: their own pieces are hidden, and `fading` draws them. */
  let faded: readonly string[] = [];
  /** The paths of the parts of the things in `faded`. */
  let fadedPaths: readonly string[] = [];
  /** Whether see-through parts stand solid for now: see `solidAt`. */
  let allSolid = false;
  /** The parts hidden because their glass stands in: those see-through or on their way. */
  const inGlass = () => (allSolid ? [] : glass.held());
  /** Hides the hidden parts, those whose glass stands in, and the things that fade. */
  const hideAll = () => hiding.apply(parts!, [...hidden, ...inGlass(), ...fadedPaths]);
  /** Stands the pins and the labels on their parts as the parts stand and show now. */
  const placePins = () => {
    if ((!pins.shown && !labels.shown) || !model || !parts) return;
    pins.place(model, parts, hiding.hides, UP);
    labels.place(model, parts, hiding.hides, UP);
    pinsAt.copy(model.matrixWorld);
    dirty = true;
  };

  /** Lays the arrows on the cycle's belts and the labels on its things, as the switches say: called when the cycle, the model or the placement changes. */
  const dressCycle = () => {
    const shown = cycle && model ? cycle : null;
    motionArrows.setBelts(
      shown && arrowScale
        ? shown.motion.belts.flatMap((belt) => {
            const box = shown.beltBoxes.get(belt.id);
            return box && arrowChoices[belt.id] !== "never" ? [{ id: belt.id, way: belt.direction, up: drawnUp, surface: belt.surface, box, ...(belt.speed !== undefined && { speed: belt.speed }) }] : [];
          })
        : [],
      arrowScale ?? 1,
    );
    motionArrows.setShown(shown !== null && arrowScale !== null);
    beltRuns = new Map();
    for (const step of shown?.motion.steps ?? []) {
      const time = step.do === "run" && arrowChoices[step.belt] === "stops" && shown!.places.times.get(step.id);
      if (time) beltRuns.set(step.belt, [...(beltRuns.get(step.belt) ?? []), time]);
    }

    labels.show(shown && labelsOn ? labelsOf(shown.motion) : []);
    shade();
  };

  /** Puts the belts' chevrons on what carries them at the playhead, and an arrow on each long move going on then. */
  const rideArrows = (poses: ReadonlyMap<string, Pose>) => {
    if (!arrowScale || !cycle || !model || !shape) return;
    const scale = arrowScale;
    const { places, motion, middles } = cycle;
    const { x, y, z } = shape.box.getSize(new Vector3());
    const long = Math.max(x, y, z) * 1000 * LONG;
    motionArrows.follow(model.matrixWorld);
    motionArrows.mount((id) => poses.get(id)?.matrix);
    const mounts = new Map<string, Matrix4 | undefined>();
    const going: Going[] = [];
    for (const step of motion.steps) {
      if (step.do !== "move" || step.group === arrowFor?.group || arrowChoices[step.group] === "never") continue;
      const time = places.times.get(step.id);
      const group = motion.groups.find((found) => found.id === step.group);
      const middle = middles.get(step.group);
      if (!time || playhead < time.start || playhead >= time.end || !group || group.kind === "carried" || !middle) continue;
      const from = places.position(step.group, time.start);
      const box = drawnBox(step.group);
      const around = aroundOf(group, box);
      if (arrowChoices[step.group] !== "always" && travelOf(group, middle, from, step.to, around) < long) continue;
      // A cycle worked out again, for new steps, groups or a new model, draws its arrows afresh.
      const key = `${cycleNumber(cycle)}:${step.id}:${from}:${step.to}:${scale}`;
      mounts.set(key, group.on === undefined ? undefined : poses.get(group.on)?.matrix);
      const distance = camera.position.distanceTo(middle.clone().divideScalar(1000).applyMatrix4(model.matrixWorld));
      going.push({ key, points: () => movePath(group, middle, from, step.to, undefined, around), thick: thickOf(group, middle, box, distance) * scale });
    }
    motionArrows.go(going, (key) => mounts.get(key));
  };
  /** Puts the cut's plane and handle where the machine stands now. */
  const placeCut = () => {
    if (!cut.cut || !shape) return;
    upright.updateMatrixWorld();
    cut.place(upright.matrixWorld, shape.centre);
    cutPlacedAt.copy(upright.matrixWorld);
  };
  /** Cuts the machine at `next`, or takes the cut away for null. `told` tells the page: the cut changed on the stage itself. */
  const cutTo = (next: SectionCut | null, told = false) => {
    // The page may hold a cut that doesn't show now, such as in Camera view: it hears of the change all the same.
    if (told) tellCut?.(next);
    if (sameCut(next, cut.cut)) return;
    cut.show(next);
    const planes = next ? cut.planes : null;
    looks.clip(model ?? null, planes);
    // What fades is drawn in copies of the model's materials.
    fading.clip(planes);
    glass.recut();
    if (looking()) {
      // Other parts are in the way now. It looks once the cut rests, not at each step of a drag.
      movedAt = performance.now();
      seeAgain = true;
    }
    shade();
    placeCut();
    dirty = true;
  };
  /** Puts the moving groups where the cycle has them at the playhead, and the mark on them. */
  const pose = () => {
    if (!model || !parts || (!cycle && !moving.moved && faded.length === 0)) return;
    const poses = cycle ? posesAt(cycle, playhead) : new Map<string, Pose>();
    movedGroups = poses.size;
    const moves = [...poses].map(([id, { matrix }]) => ({ paths: cycle!.paths.get(id) ?? [], pose: matrix }));
    // A copy of a carried thing is always drawn by `fading`, from the pieces of the thing it copies.
    const copyOf = cycle?.copyOf ?? new Map<string, string>();
    const out = [...poses].flatMap(([id, { shown }]) => (shown < 1 || copyOf.has(id) ? [id] : []));
    fadingGroups = [...poses.values()].filter(({ shown }) => shown > 0 && shown < 1).length;
    if (out.length !== faded.length || out.some((id, at) => id !== faded[at])) {
      // The things that fade changed: every thing shows for a moment, so each stands where it is
      // now, and those that fade are drawn by `fading` from there, and hidden.
      faded = out;
      fadedPaths = out.flatMap((id) => cycle!.paths.get(id) ?? []);
      hiding.apply(parts, [...hidden, ...inGlass()]);
      moving.apply(model, parts, moves, hiding.hides);
      fading.show(
        model,
        out.map((id) => {
          const of = copyOf.get(id);
          const pieces = (cycle!.paths.get(of ?? id) ?? []).flatMap((path) => parts!.piecesOf(path)).filter((piece) => !hiding.hides(piece));
          return { id, pose: poses.get(id)!.matrix, pieces, ...(of !== undefined && { drawnAt: poses.get(of)?.matrix ?? new Matrix4() }) };
        }),
      );
      hideAll();
      // The mark leaves what is marked of the things that fade now, and comes back on those that don't any more.
      remark();
    } else moving.apply(model, parts, moves, hiding.hides);
    fading.place(model, poses);
    shades.place(poses);
    if (marks.shown && cycle && (marksMove ??= markedMoves())) marks.follow();
    placePins();
    rideArrows(poses);
    dirty = true;
  };
  /** The paths of the selected and the marked parts. */
  const markedPaths = () => [...selected, ...alsoMarked];
  /** Whether a piece of a marked part belongs to a group or belt of the cycle. */
  const markedMoves = () => {
    if (!parts) return false;
    const marked = new Set(markedPaths().flatMap((path) => parts!.piecesOf(path).map(pieceKey)));
    return [...cycle!.paths.values()].some((paths) => paths.some((path) => parts!.piecesOf(path).some((piece) => marked.has(pieceKey(piece)))));
  };
  /** The box of a group's parts as drawn, in mm, or undefined while there is none. */
  const drawnBox = (id: string) => (measured?.model === model ? measured?.boxes.get(id) : undefined);
  /** Draws the chosen step's arrow, from the cycle's groups and their middles as drawn. */
  const drawArrow = () => {
    const group = arrowFor && cycle?.motion.groups.find((found) => found.id === arrowFor!.group);
    const middle = arrowFor && cycle?.middles.get(arrowFor.group);
    if (!arrowFor || !group || !middle || !model) moveArrow.hide();
    else {
      // A group mounted on another moves with it: the arrow stands where the mount has it as the step starts.
      const mount = group.kind !== "carried" && group.on !== undefined ? posesAt(cycle!, arrowFor.at).get(group.on)?.matrix : undefined;
      const box = drawnBox(group.id);
      moveArrow.show(movePath(group, middle, arrowFor.from, arrowFor.to, mount, aroundOf(group, box)), model.matrixWorld, camera.position, (distance) => thickOf(group, middle, box, distance));
    }
    dirty = true;
  };
  /** Where `piece` was drawn, wherever the cycle has it now, also a hidden copy, which stands there shrunk to a point. */
  const drawnAt = (piece: Piece) => moving.drawnAt(piece) ?? (piece.copy === undefined ? undefined : hiding.placeOf(piece.mesh as InstancedMesh, piece.copy, new Matrix4()));
  /** Works out the cycle of `motion` for the model on the stage: its groups' parts, and their boxes and middles as drawn. */
  const cycleFor = (motion: ShownMotion) => {
    const paths = movingParts(motion);
    // The groups are measured again only for another model or other moving parts: an edit of the steps keeps them.
    const movingNow = JSON.stringify([[...paths], motion.groups.map((group) => (group.kind === "carried" ? group.copies : undefined))]);
    if (model && parts && (measured?.model !== model || measured.parts !== movingNow)) {
      const middles = new Map<string, Vector3>();
      const boxes = new Map<string, DrawnBox>();
      // The things that fade show again, so their boxes are measured as drawn: `pose` draws them again.
      if (faded.length > 0) {
        faded = fadedPaths = [];
        fading.show(model, []);
        hideAll();
        remark();
      }
      moving.apply(model, parts, [], hiding.hides);
      for (const group of motion.groups) {
        // A shared file says how big a group was that is not whole in it.
        const box = group.box ?? boxOf(model, parts, group.parts, drawnAt);
        if (!box) continue;
        boxes.set(group.id, box);
        middles.set(group.id, middleOfBox(box));
      }
      const beltBoxes = new Map(motion.belts.flatMap((belt) => [boxOf(model!, parts!, belt.parts, drawnAt)].flatMap((box) => (box ? [[belt.id, box] as const] : []))));
      measured = { model, parts: movingNow, middles, boxes, beltBoxes };
      marksMove = undefined;
      tellMiddles?.(middles, boxes);
    }
    const { middles, boxes, beltBoxes } = model && measured?.model === model ? measured : { middles: new Map<string, Vector3>(), boxes: new Map<string, DrawnBox>(), beltBoxes: new Map<string, DrawnBox>() };
    const copyOf = new Map(carriedThings(motion.groups).flatMap((thing) => (thing.copyOf === undefined ? [] : [[thing.id, thing.copyOf] as const])));
    return { ...cycleOf(motion, boxes), paths, middles, copyOf, beltBoxes };
  };
  /** The paths of the parts that are hidden now: those someone hid, `ownHidden`, or while a film shows what that leaves out. */
  let hidden: readonly string[] = [];
  let ownHidden: readonly string[] = [];
  /** Whether the parts someone hid count for nothing at all, also for how big the machine is. */
  let hiddenGone = false;
  let filmHiding: FilmHiding | null = null;
  /** While `hiddenAs` runs, the pieces it hides: nothing is drawn on screen then. */
  let borrowed: ReadonlySet<string> | null = null;
  /** What the see-through parts are in front of, if anything. */
  let seeTarget: SeeTarget | null = null;
  /** The parts a playing step draws see-through, in place of what `seeTarget` looks at. */
  let stepGlass: readonly string[] | null = null;
  /** The parts each one that asked wants see-through, by who asked, such as a step or the tour: `stepGlass` is all of them. */
  const glassFrom = new Map<string, readonly string[]>();
  /** Whether anything is drawn see-through on purpose: a target looked at, or a step's glass. */
  const looking = () => seeTarget !== null || stepGlass !== null;
  /** The paths of the parts drawn see-through. Their own pieces are hidden, so clicks go through them. */
  let seeing: readonly string[] = [];
  /** The camera moved, or what is looked at changed: look again once it rests. */
  let seeAgain = false;
  /** When the camera last moved, in milliseconds. */
  let movedAt = 0;
  let tellSeeThrough: ((paths: readonly string[]) => void) | undefined;
  /** What doesn't show for framing: hidden parts, not see-through ones, which still belong to the picture. */
  const shownHiding: Shown = { hides: (piece) => hiding.hides(piece) && (!glass.has(piece) || borrowed?.has(pieceKey(piece)) === true), placeOf: hiding.placeOf };
  /** Hides the hidden parts, those see-through or on their way, and the things that fade. */
  const applyHidden = () => {
    if (!model || !parts) return;
    hideAll();
    // A part shown again stands where it was when it hid: the cycle puts it where it is now. The
    // things that fade are drawn again, from the parts that show now.
    faded = [];
    pose();
    // A small picture shows other parts for a moment: the shades stay when it is all as it was.
    if (!borrowed && hiddenNow() !== shadedFor) shade();
    dirty = true;
  };
  /** The paths a film's `hiding` hides. A sub-assembly with a part in it that shows makes way for its other parts. */
  const pathsOf = (film: FilmHiding): readonly string[] => {
    if (film.shows.length === 0 || !parts) return film.hides;
    const index = parts;
    const hides = hiddenBy(film);
    const holding = new Set(film.shows.flatMap((path) => [path, ...above(path)]));
    return film.hides.flatMap((path) => (holding.has(path) ? [...new Set(index.piecesOf(path).flatMap((piece) => index.pathOf(piece) ?? []))].filter(hides) : [path]));
  };
  /** The keys of the pieces of the parts at `paths`. */
  const keysOf = (paths: readonly string[]) => new Set(paths.flatMap((path) => parts!.piecesOf(path)).map(pieceKey));
  /** Hides the parts that are to be hidden now, in place of those that were. */
  const hideAnew = () => {
    hidden = filmHiding ? pathsOf(filmHiding) : ownHidden;
    if (!model || !parts) return;
    // Hiding is at once, also of a see-through part. The others stay as they are until it looks again, so none blinks
    // where a film goes on to a shot that hides other parts.
    const [had, still] = [seeing.length, glassOf(glass.held())];
    seeing = seeing.filter((path) => still.has(path));
    seeAgain = looking();
    glass.only(still);
    applyHidden();
    if (seeing.length < had) tellSeeThrough?.(seeing);
    if (shape) shape.fromStart = undefined;
    facingSeen = undefined;
    mark();
  };
  /** The pieces to draw as glass of each part at `paths`: a hidden part has none, and a sub-assembly not those that are hidden in it. */
  const glassOf = (paths: readonly string[]) => {
    const gone = keysOf(hidden);
    const showing = paths.map((path) => [path, parts!.piecesOf(path).filter((piece) => !gone.has(pieceKey(piece)))] as const);
    return new Map(showing.filter(([, pieces]) => pieces.length > 0));
  };
  /** Fades the parts of `next`, as `glassOf` gives them, to glass, and every other one back to solid. */
  const fadeToSeeing = (next: ReadonlyMap<string, readonly Piece[]> = new Map()) => {
    if (!model || !parts) return;
    model.updateWorldMatrix(true, true);
    const before = glass.held();
    glass.set(next, hiding.placeOf);
    applyHidden();
    // With no fade between, a part is solid at once.
    const held = new Set(glass.held());
    if (before.some((path) => !held.has(path))) remark();
  };
  /** Whether every shape of the model has its search tree, or they are being built. */
  let trees = { built: false, building: false };
  /**
   * Builds the model's search trees in spare moments, a few shapes at a time, so the first look for
   * what is in the way finds them ready: its rays cross half the machine, and building the trees of
   * all it meets at once would hold the page for a moment. The first face you aim at while picking one
   * would too. Started when there is something to look at or a face to pick, never while the model
   * opens.
   */
  const buildTrees = () => {
    if (trees.built || trees.building) return;
    const these = trees;
    these.building = true;
    inSpareMoments((more) => trees !== these || !model || (these.built = prepareSome(model, more)));
  };
  let stopShading: (() => void) | undefined;
  /** What was hidden or see-through when the shades were made: those parts are in none of them. */
  let shadedFor: string | undefined;
  const hiddenNow = () => [...hidden, ...glass.held()].join("\n");
  /** What casts a shadow changed: each part casts its own again. */
  const unshade = () => {
    stopShading?.();
    stopShading = undefined;
    shadedFor = undefined;
    shades.forget();
  };
  /** Makes the shades of the cycle's groups and of what stands still, once the page has a moment. A cut goes through the shadows too, so there each part keeps its own. */
  const shade = () => {
    unshade();
    if (plain || !standing || !parts || !cycle || cut.cut) return;
    shadedFor = hiddenNow();
    const making = shades.make(standing, parts, cycle.paths, [...hidden, ...glass.held()], farShapes.lightest);
    stopShading = inSpareMoments((more) => {
      while (more()) {
        if (!making.next().done) continue;
        // They were made as drawn: each goes where its group is now.
        if (cycle) shades.place(posesAt(cycle, playhead));
        return true;
      }
      return false;
    });
  };
  /** Makes the see-through parts solid again, and looks again when the camera rests if something is still looked at. */
  const solidAgain = () => {
    seeAgain = looking();
    const had = seeing.length > 0;
    seeing = [];
    fadeToSeeing();
    if (had) tellSeeThrough?.(seeing);
  };
  /** Draws the mark on the selected parts of the model as it stands now, on the pieces that show. */
  const mark = () => {
    model?.updateWorldMatrix(true, true);
    const pieces = parts ? markedPaths().flatMap((path) => parts!.piecesOf(path)).filter((piece) => !hiding.hides(piece)) : [];
    marks.show(pieces);
    farShapes.keep(pieces.map(({ mesh }) => mesh));
    marksMove = undefined;
    placePins();
    dirty = true;
  };
  /** Marks what is marked again, if anything: other parts show now. */
  const remark = () => {
    if (markedPaths().length > 0) mark();
  };
  let tellPick: ((path: string | null, adds: boolean) => void) | undefined;
  let tellMenu: ((path: string | null, at: { x: number; y: number }) => void) | undefined;
  /** Where the right button went down, until it comes up. */
  let rightPressed: { x: number; y: number; dragged: boolean } | undefined;
  let tellFace: FaceWatch | undefined;
  /** Whether the face under the pointer can be picked, while a face is picked: null off the model. */
  let fitsHere: boolean | null = null;
  /** Where the pointer went, while a face is picked, for the next frame to look under it once. */
  let hovered: { clientX: number; clientY: number } | undefined;
  /** The floor's height in the scene someone picked, or null for the model's lowest point. */
  let ground: number | null = null;
  /** The pointer over the stage when it is over no factory handle. */
  const restingCursor = () => (tellFace ? (fitsHere === false ? "not-allowed" : "crosshair") : "");
  let tellMaterials: ((found: FoundMaterials) => void) | undefined;
  let tellSizes: ((sizes: ReadonlyMap<string, number>) => void) | undefined;
  /** The CAD colours of the model on the stage, found once per model. */
  let used: FoundMaterials["used"] = [];
  const found = () => tellMaterials?.({ used, selected: new Map(selected.map((path) => [path, parts ? looks.coloursOf(parts, path) : []])) });
  /** Frees a model, with the copies of materials its parts were given. */
  const drop = (made: Object3D) => {
    looks.restore(made);
    release(made);
  };
  /** Stand-ins that keep the cut's shaders built, from `prepareCut`, until the model goes. */
  let cutShaders: { dispose(): void } | undefined;
  const dropCutShaders = () => {
    cutShaders?.dispose();
    cutShaders = undefined;
  };
  /** Where the pointer went down, and whether it has left that spot since, to tell a click from a drag. */
  let pressed: { x: number; y: number; dragged: boolean } | undefined;
  const farFrom = (from: { x: number; y: number }, event: PointerEvent) => Math.hypot(event.clientX - from.x, event.clientY - from.y) > CLICK_WITHIN;
  const raycaster = new Raycaster();
  const canvas = renderer.domElement;
  // The browser took the graphics chip away, such as when its driver started again, and gives it back empty.
  // three.js fills it with the machine again for the next picture, but asks for none itself. It has no copy of
  // the scenes, which were made on the chip: they are made again.
  canvas.addEventListener("webglcontextrestored", () => {
    scenes.clear();
    styles?.forget();
    if (wanted) lightWith(wanted);
    dirty = true;
  });
  /** Points `raycaster` from the camera through the pointer. */
  const aimAt = (event: { clientX: number; clientY: number }) => {
    const box = canvas.getBoundingClientRect();
    raycaster.setFromCamera(new Vector2(((event.clientX - box.left) / box.width) * 2 - 1, 1 - ((event.clientY - box.top) / box.height) * 2), camera);
  };
  // A press on a handle, the factory's or the cut's, drags it, and never turns the model or picks a
  // part: these listen first, and stop the press from reaching the others.
  const floorPlane = new Plane();
  const onFloor = new Vector3();
  const handles: Handle[] = [
    // A factory handle moves the aisle line, and what stands beyond it, along the floor.
    (aimed) => {
      const side = laidOut ? factory.handleAt(aimed) : undefined;
      if (!side) return undefined;
      return {
        move(at) {
          floorPlane.set(UP, -factory.floorHeight());
          if (!laidOut || !at.ray.intersectPlane(floorPlane, onFloor)) return;
          const space = factory.spaceAt(side, onFloor);
          if (space === laidOut.space) return;
          laidOut = { ...laidOut, space };
          factory.show(laidOut);
          dirty = true;
          tellSpace?.(space);
        },
      };
    },
    // The cut's handle moves the cut along its normal, from where it was taken.
    (aimed) => {
      const from = cut.cut;
      const anchor = cut.handle.position.clone();
      const start = from && cut.handleAt(aimed) ? cut.along(aimed.ray, anchor) : null;
      if (!from || start === null) return undefined;
      return {
        move(at) {
          const to = cut.along(at.ray, anchor);
          if (to !== null) cutTo(cut.moved(from, to - start), true);
        },
      };
    },
  ];
  /** The drag of the first handle `aimed` points at, if any. */
  const grab = (aimed: Raycaster) => handles.reduce<Drag | undefined>((found, handle) => found ?? handle(aimed), undefined);
  canvas.addEventListener(
    "pointerdown",
    (event) => {
      if (event.button !== 0 || (!laidOut && !cut.cut)) return;
      aimAt(event);
      held = grab(raycaster);
      if (!held) return;
      heldBy = event.pointerId;
      event.stopImmediatePropagation();
      canvas.setPointerCapture(event.pointerId);
      canvas.style.cursor = "grabbing";
    },
    { capture: true },
  );
  canvas.addEventListener(
    "pointermove",
    (event) => {
      if (!held && !laidOut && !cut.cut) return;
      aimAt(event);
      if (!held) {
        canvas.style.cursor = grab(raycaster) ? "grab" : restingCursor();
        return;
      }
      event.stopImmediatePropagation();
      held.move(raycaster);
    },
    { capture: true },
  );
  // The drag ends when its pointer lets go, and also when the browser takes the pointer away, such
  // as for a pen that leaves the screen: else the handle would follow the pointer with nothing held.
  const letGoHandle = (event: PointerEvent) => {
    if (!held || event.pointerId !== heldBy) return;
    event.stopImmediatePropagation();
    held = heldBy = undefined;
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
    canvas.style.cursor = "grab";
  };
  for (const end of ["pointerup", "pointercancel", "lostpointercapture"] as const) canvas.addEventListener(end, letGoHandle, { capture: true });
  canvas.addEventListener("pointerdown", (event) => (pressed = event.button === 0 && event.isPrimary ? { x: event.clientX, y: event.clientY, dragged: false } : undefined));
  canvas.addEventListener("pointerdown", (event) => {
    if (event.button === 2) rightPressed = { x: event.clientX, y: event.clientY, dragged: false };
  });
  // The menu opens as the right button comes up, so a right-drag that moves the camera opens none.
  canvas.addEventListener("contextmenu", (event) => {
    if (tellMenu) event.preventDefault();
  });
  canvas.addEventListener("pointerup", (event) => {
    const from = rightPressed;
    if (event.button !== 2 || !from) return;
    rightPressed = undefined;
    if (!tellMenu || tellFace || !model || !parts || from.dragged || farFrom(from, event)) return;
    aimAt(event);
    tellMenu(pick(model, parts, raycaster, hiding.hides, cut.planes) ?? null, { x: event.clientX, y: event.clientY });
  });
  // On a touch screen a long press opens the menu, as the right button does with a mouse. Moving
  // the finger, lifting it or a second finger for a pinch cancels it.
  let holding: { timer: number; x: number; y: number } | undefined;
  const letGo = () => {
    if (holding) clearTimeout(holding.timer);
    holding = undefined;
  };
  canvas.addEventListener("pointerdown", (event) => {
    letGo();
    if (event.pointerType !== "touch" || !event.isPrimary || !tellMenu) return;
    const at = { x: event.clientX, y: event.clientY };
    const { pointerId } = event;
    const timer = window.setTimeout(() => {
      holding = undefined;
      if (!live || !tellMenu || tellFace || !model || !parts) return;
      // The finger comes up later: that is no tap, so it selects nothing more, and the menu that
      // opens now must not take it for a tap outside. The lift and its click stop at the window.
      // The camera hears the touch end now, as a cancel, so it doesn't wait for that lift and take
      // the next finger for a second one, to pinch.
      pressed = undefined;
      canvas.dispatchEvent(new PointerEvent("pointercancel", { pointerId, pointerType: "touch", isPrimary: true }));
      const kinds = ["pointerup", "touchend", "mousedown", "mouseup", "click"] as const;
      const stop = (lift: Event) => {
        lift.stopPropagation();
        if (lift.type === "click") done();
      };
      const done = () => kinds.forEach((kind) => window.removeEventListener(kind, stop, true));
      kinds.forEach((kind) => window.addEventListener(kind, stop, true));
      window.setTimeout(done, 2000);
      aimAt({ clientX: at.x, clientY: at.y });
      tellMenu(pick(model, parts, raycaster, hiding.hides, cut.planes) ?? null, at);
    }, LONG_PRESS);
    holding = { timer, ...at };
  });
  for (const end of ["pointerup", "pointercancel"] as const) canvas.addEventListener(end, letGo);
  // A drag that ends where it began is still a drag.
  canvas.addEventListener("pointermove", (event) => {
    if (holding && farFrom(holding, event)) letGo();
    if (pressed && farFrom(pressed, event)) pressed.dragged = true;
    if (rightPressed && farFrom(rightPressed, event)) rightPressed.dragged = true;
    // Turning the model moves the face away: the marker waits for the pointer to come up.
    if (tellFace && !held) hovered = pressed ? undefined : event;
    if (pressed?.dragged) faceUnder(null);
  });
  canvas.addEventListener("pointerleave", () => {
    hovered = undefined;
    faceUnder(null);
  });
  /** Shows the marker on `face`, or none, and tells whether it fits when that changes. */
  const faceUnder = (face: FaceHit | null) => {
    const fits = face && tellFace ? tellFace.fits(face) : null;
    if (face) faceMarker.show(face.at, new Vector3(...face.normal), fits === true);
    else if (faceMarker.shown) faceMarker.hide();
    else if (fitsHere === null) return;
    marked = true;
    if (fits === fitsHere) return;
    fitsHere = fits;
    if (!held) canvas.style.cursor = restingCursor();
    tellFace?.hover?.(fits);
  };
  canvas.addEventListener("pointerup", (event) => {
    const from = pressed;
    pressed = undefined;
    if (!from || !model || from.dragged || farFrom(from, event)) return;
    aimAt(event);
    // A click on the stage ends the see-through: you look at something else now. A playing step's glass stays.
    if (!tellFace && seeTarget) {
      seeTarget = null;
      solidAgain();
    }
    if (tellFace) {
      const face = faceAt(model, raycaster, hiding.hides, cut.planes);
      if (!face) return;
      faceUnder(face);
      // Before it is told, so a pick that ends the picking still pulses.
      if (tellFace.fits(face) && !still) faceMarker.pulse(performance.now());
      tellFace.pick(face);
    } else if (tellPick && parts) tellPick(pick(model, parts, raycaster, hiding.hides, cut.planes) ?? null, event.shiftKey);
  });
  /**
   * The whole model's box, its centre and its radius, found once per model, and what the camera
   * sees of the parts that show from the starting side, found once per change of what is hidden:
   * framing it again costs little.
   */
  let shape: { box: Box3; centre: Vector3; radius: number; fromStart?: Seen } | undefined;
  /** Pixels of the box's sides under cards: what was asked for, and what the view shows now. */
  let covered = { left: 0, right: 0, bottom: 0 };
  let shown = { left: 0, right: 0, bottom: 0 };
  const canTurn = !still && !plain;
  /** The selected part blinks, at most this often: a picture every 33 ms, 30 a second. Not for someone who asked for less motion, nor without a graphics chip, where each picture costs a lot. */
  const blinks = canTurn;
  const BLINK_EVERY = 33;
  let blinked = 0;
  /** Until the stage goes. */
  let live = true;
  /** Goes up with each load, and when the stage goes, so only the newest load ever shows. */
  let loads = 0;
  let dirty = true;
  /** The size of a film's pictures while it films: the box's own size then counts for nothing. */
  let filming: { width: number; height: number } | null = null;
  /** The mark's blink moved on: the mark casts no shadow, so a picture for it alone keeps the last shadow. */
  let glowed = false;
  /** Only the camera moved: the sun stands still with the machine, so a picture for it keeps the last shadow. */
  let viewed = false;
  // The controls say when they moved the camera. They also move it between two frames, such as on
  // a scroll that zooms, which the draw loop would never see.
  controls.addEventListener("change", () => {
    if (steering) {
      // A press that has not moved yet may still be a click, which picks a part and leaves the camera be.
      if ((pressed && !pressed.dragged) || (rightPressed && !rightPressed.dragged)) {
        controls.target.copy(steered.target);
        camera.position.copy(steered.position);
        camera.lookAt(steered.target);
        return;
      }
      takeOver();
    }
    viewed = true;
    movedAt = performance.now();
    if (looking()) seeAgain = true;
  });
  let frame = 0;
  let before = performance.now();
  let tellCost: ((cost: Cost) => void) | undefined;
  let quality: Quality = {};
  /** The style someone asked for. */
  let style: VisualStyle = "shaded";
  /** The picture stayed slow at high, so "automatic" now draws at standard. */
  let lowered = false;
  const pace = createPace();
  /** Leaves the computer half of its time while the processor draws. */
  const breath = plain ? { fence: createFence(renderer.getContext() as WebGL2RenderingContext), rest: createRest() } : undefined;
  /** How many models are loading: the page is busy then, which says nothing about the picture. */
  let loading = 0;
  let tellLevel: ((drawn: Drawn) => void) | undefined;
  /** Whether you hold the camera now, and whether it has moved since without resting. */
  let grabbed = false;
  let turning = false;
  /** Whether the picture moves by itself: a glide, a panel it steps aside for, a tour or the cycle that plays. And when it last did. */
  let going = false;
  let wentAt = -Infinity;
  /** How much less sharp a moving picture is drawn here, so it stays smooth. */
  const ease = createEase();
  /** How big the box on the page is. Measured only when it changes: asking the page in every picture would make it lay itself out in the middle of a drag. */
  let boxSize = { width: container.clientWidth, height: container.clientHeight };
  /** When the picture was last drawn again only for what blinks or flows in it, such as the selected part, and whether it still does. */
  let beatAt = -Infinity;
  let beating = false;
  /** The style the picture is drawn in. */
  const styleNow = (): LiveStyle => (plain ? "shaded" : filming ? liveStyle(style) : styleReady);
  /** The style whose shaders are ready. The one before it stays while those of a new one are made. */
  let styleReady: LiveStyle = "shaded";
  /** What draws the styles that three.js doesn't, once one of them showed. */
  let styles: Styles | undefined;
  /** Whether the last picture was one of theirs, so its shadow, if any, is no use for a shaded one. */
  let styled = false;
  /** Pixels drawn for each pixel of the screen: the chosen sharpness, or less while pictures follow each other. */
  const sharpness = (graded: Graded) => {
    const pixels = boxSize.width * boxSize.height * screenPixels ** 2;
    // The other styles keep a resting picture and lay what blinks over it, so that costs them little.
    const shaded = styleNow() === "shaded";
    const most = sharpnessOf(graded.sharpness, pixels, { moving: turning || going, busy: beating && shaded, share: ease.share });
    // The other styles add up many pictures while the view rests: more pixels than the screen has would show nothing more. A small view, such as the film in the Share window, always moves.
    if (shaded) return most;
    // Lines cost little, and drawn with fewer pixels they blur: an outline has all of them, also while it moves.
    const cap = isSmall(pixels) ? 2 : 1;
    return Math.min(styleNow() === "outline" ? sharpnessOf(cap, pixels, { moving: false, busy: false, share: 1 }) : most, cap);
  };
  /** What the picture is drawn at now. A sharpness set by hand is for the shaded style: the others have no setting for it. */
  const gradedNow = () => {
    const heeded = { ...quality };
    if (styleNow() !== "shaded") delete heeded.sharpness;
    return gradedBy(heeded, lowered);
  };
  /** Whether the canvas is empty, or holds another picture than the view: then the view is drawn with the next frame, whatever rests. */
  let spoiled = false;
  const spoil = () => {
    viewed = spoiled = true;
  };
  /** Draws as sharp as the movement allows now, when that changed. */
  const sharpen = () => {
    const ratio = screenPixels * sharpness(gradedNow());
    if (renderer.getPixelRatio() === ratio) return;
    renderer.setPixelRatio(ratio);
    spoil();
  };
  const tellDrawn = () => tellLevel?.({ level: gradedBy(quality, lowered).level, lowered, plain, style: styleNow() });
  /** Draws at the chosen quality. */
  const grade = () => {
    ease.again();
    const graded = gradedNow();
    renderer.setPixelRatio(screenPixels * sharpness(graded));
    spoil();
    if (key.shadow.mapSize.x !== graded.shadowDetail) {
      key.shadow.mapSize.set(graded.shadowDetail, graded.shadowDetail);
      // The shadow's picture is made at one size: a new size needs a new one.
      key.shadow.map?.dispose();
      key.shadow.map = null;
    }
    floor.visible = graded.floorShadow;
    tellDrawn();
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
  /** Moves the see-through parts on to the moment `now`, in milliseconds. */
  const fade = (now: number) => {
    const { fading, solid } = glass.step(now);
    if (fading) dirty = true;
    if (!solid) return;
    applyHidden();
    remark();
  };
  /** Stands what goes with the machine or the camera where it belongs now. */
  const placeAround = () => {
    // The machine stood up again or turned: the cut goes with it.
    if (cut.cut && !cutPlacedAt.equals(upright.matrixWorld)) {
      placeCut();
      dirty = true;
    }
    // What stands between the camera and the machine in the factory steps aside, such as a row of racks.
    if (laidOut && factory.facing(camera.position)) dirty = true;
  };
  /** Draws what `eye` sees in the shaded style, with what is far away in its lighter shape, for a picture `height` pixels high. */
  const renderShaded = (eye: PerspectiveCamera, height: number) => {
    if (styled) renderer.shadowMap.needsUpdate = true;
    styled = false;
    eye.updateMatrixWorld();
    farShapes.draw(eye, height, () => renderer.render(scene, eye));
  };
  /** What draws the other styles, made the first time one is asked for. */
  const ownStyles = () =>
    (styles ??= createStyles({
      renderer,
      scene,
      camera,
      target: controls.target,
      machine: upright,
      fading: fading.group,
      factory,
      disc: disc.mesh,
      shadowFloor: floor,
      over: [marks.group, glass.group, faceMarker.group, moveArrow.group, motionArrows.group, cut.handle, grid.mesh],
      key,
      sky,
      fill,
      radius: () => shape!.radius,
      dark: () => darkNow,
    }));
  /** The ray traced picture over the live one, while someone wants it. */
  let rays: RaysView | undefined;
  /** What a ray traced picture shows now. With `forFilm`, skips live-view guards and includes see-through parts. */
  const raysSnapshot = (forFilm = false) => {
    if (!model || !shape) return undefined;
    if (!forFilm && (loading || playing || glide || styleNow() !== "realistic" || marks.shown || cut.cut || faceMarker.shown || factory.handles.visible)) return undefined;
    scene.updateMatrixWorld();
    camera.updateMatrixWorld();
    const { centre, radius } = shape;
    return {
      things: forFilm ? [upright, fading.group, glass.group] : [upright, fading.group],
      around: laidOut ? ({ kind: "hall", hall: factory.hall, middle: factory.group.position } as const) : backdrop ? ({ kind: "room" } as const) : ({ kind: "studio", paper: new Color(paper) } as const),
      room: wanted ?? "studio",
      lit: { sun: { from: sunFrom, colour: key.color, strength: key.intensity, soft: key.shadow.radius }, fill: { from: fillFrom, strength: fill.intensity }, reflections: scene.environmentIntensity },
      floor: disc.mesh.position,
      middle: centre,
      radius,
      camera,
      focus: camera.position.distanceTo(controls.target),
      exposure: renderer.toneMappingExposure,
    };
  };
  const raysPicture = () => raysSnapshot(false);
  /** Gets the chosen style ready beside the page, also for a model that isn't on the stage yet, and then shows it. */
  async function readyStyle(made?: Object3D) {
    const wanted = liveStyle(style);
    if (!plain && wanted !== "shaded" && (made || model)) await ownStyles().warm(wanted, made);
    if (liveStyle(style) !== wanted || styleReady === wanted) return;
    styleReady = wanted;
    ease.again();
    sharpen();
    tellDrawn();
    dirty = true;
  }
  /** Draws one picture in the style that shows. */
  const render = () => {
    const now = styleNow();
    if (now === "shaded" || !shape) return renderShaded(camera, canvas.height);
    const styles = ownStyles();
    // Something shaded was drawn since, such as the small picture of a tour's camera.
    if (!styled) styles.restart();
    styled = true;
    const moving = turning || going;
    const { level, sharpness } = gradedNow();
    const drawing = { style: now, level, moving, filming: filming !== null, share: Math.min(1, sharpness) * (moving ? ease.share : 1) };
    camera.updateMatrixWorld();
    // The realistic style draws the machine three times: while it moves, less of it has to be fine.
    farShapes.draw(camera, canvas.height * (now === "realistic" && drawing.moving && !drawing.filming ? 0.5 : 1), () => styles.draw(drawing));
  };
  /** Draws the scene as it stands. Its shadow is drawn again only when something but the camera changed. */
  const paint = () => {
    zoomGrid();
    if (cut.cut) cut.size(camera.position);
    renderer.shadowMap.needsUpdate = dirty;
    render();
  };
  /** Draws the picture and what lies over it, and leaves nothing to draw. */
  const drawAll = () => {
    paint();
    if (pins.shown) pins.draw(camera, boxSize.width, boxSize.height);
    if (labels.shown) labels.draw(camera, boxSize.width, boxSize.height);
    dirty = glowed = viewed = spoiled = false;
    breath?.fence.set();
    breath?.rest.drew(before);
    const axes = tellView && newAxes(camera, toldView);
    if (axes) tellView?.((toldView = axes));
  };
  const draw = (now: number) => {
    frame = requestAnimationFrame(draw);
    // The seconds since the last frame, so the slow turn takes as long on every screen. A tab that
    // was hidden for a while comes back with one small turn, not a jump. The glide beside a card
    // takes the real time, so it ends on time on a slow computer too.
    const seconds = (now - before) / 1000;
    before = now;
    if (filming) return;
    // It counts as moving a moment longer than it moves, so a drag of an edge never flickers.
    // A camera that is held still, such as in a tour that waits, rests like any other.
    if (follow(seconds) || glide || (steering && (dirty || viewed)) || playing) wentAt = now;
    if (going !== now - wentAt < REST_MS) {
      going = !going;
      if (!going) ease.rest();
      sharpen();
    }
    // The belts' chevrons flow on all the time, the way each carries, as most belts run on while the
    // cycle goes; a belt that stops between runs only while the playhead is in one. At the cycle's
    // pace while it plays, and while it stands a picture at most every 33 ms, as the blink.
    if (arrowScale && cycle && (playing || canTurn)) {
      idle += seconds;
      if (playing || idle >= BLINK_EVERY / 1000) {
        const runs = (id: string) => arrowChoices[id] !== "stops" || (beltRuns.get(id) ?? []).some(({ start, end }) => playhead >= start && playhead < end);
        if (motionArrows.flow(Math.min(idle, 0.1) * (playing?.speed ?? 1), runs)) glowed = true;
        idle = 0;
      }
    }
    if (playing && cycle) {
      const length = cycle.places.cycle;
      playhead += Math.min(seconds, 0.1) * playing.speed;
      if (playing.until !== undefined && playhead >= playing.until) {
        playhead = playing.until;
        playing = null;
      } else if (playhead >= length) {
        if (playing.loop && length > 0) playhead %= length;
        else {
          playhead = length;
          playing = null;
        }
      }
      pose();
      tellPlayhead?.(playhead, playing !== null, movedGroups, fadingGroups);
    }
    if (glide) glideOn(seconds);
    else if (!steering) {
      controls.update(Math.min(seconds, 0.1));
      // Back above the floor, you stay above it, unless you may turn below it.
      if (!belowFloor && controls.maxPolarAngle > LOWEST && controls.getPolarAngle() <= LOWEST) controls.maxPolarAngle = LOWEST;
    }
    if (arriving) arriving.done = Math.min(1, arriving.done + seconds / GLIDE_SECONDS);
    if (widening) {
      widening.done = Math.min(1, widening.done + seconds / GLIDE_SECONDS);
      if (widening.done === 1) widening = undefined;
      look();
    }
    for (const listener of frameListeners) listener(seconds);
    if (seeAgain && !glide && now - movedAt >= REST_MS) lookThrough();
    if (turning && !grabbed && now - movedAt >= REST_MS) {
      turning = false;
      // It coasts on for seconds more, in steps nobody sees, and each would start a resting picture afresh.
      // Not while a tour holds the camera again: that step would count as your hand, and take it back.
      if (!steering) endCoast();
      if (!going) ease.rest();
      sharpen();
    }
    fade(now);
    if (hovered && model) {
      aimAt(hovered);
      hovered = undefined;
      faceUnder(faceAt(model, raycaster, hiding.hides, cut.planes) ?? null);
    }
    if (faceMarker.shown) marked = faceMarker.step(camera.position, now) || marked;
    placeAround();
    if (model && moveArrow.follow(model.matrixWorld)) dirty = true;
    // The model stood up again or moved: the pins go with it.
    if (model && (pins.shown || labels.shown) && !pinsAt.equals(model.matrixWorld)) placePins();
    if (model && motionArrows.group.visible && !motionArrows.group.matrix.equals(model.matrixWorld)) {
      motionArrows.follow(model.matrixWorld);
      dirty = true;
    }
    if (marked) {
      glowed = true;
      marked = false;
    }
    if (blinks && marks.shown && now - blinked >= BLINK_EVERY) {
      marks.blink(now);
      blinked = now;
      glowed = true;
    }
    if (glowed) beatAt = now;
    if (beating !== now - beatAt < REST_MS) {
      beating = !beating;
      sharpen();
    }
    counted.offered++;
    // Without a graphics chip the time goes into triangles, never into pixels.
    if (!plain && !loading && (going || turning) && (dirty || viewed) && ease.took(seconds, styleNow() === "realistic" ? DETAILED : SMOOTH)) sharpen();
    // Without a graphics chip, but never under your hand. What waits is drawn with the next picture.
    const resting = breath && !turning && !grabbed && breath.rest.rests(now, () => breath.fence.waits);
    if (mirror && !resting) mirrorOn(mirror, now);
    if (rays) {
      if (dirty || viewed || turning || going || marks.shown) rays.changed();
      else rays.rest();
    }
    // A view that rests gets finer, picture by picture. Not under a ray traced one: it needs the whole graphics chip.
    if (styled && styles?.unfinished && !turning && !going && !rays?.busy) viewed = true;
    if ((dirty || glowed || viewed) && (spoiled || !resting)) {
      drawAll();
      counted.drawn++;
    }
    reportCost(now);
  };
  frame = requestAnimationFrame(draw);

  /** Picks the grid's squares for how close the camera is, and says so when their size changes. */
  function zoomGrid() {
    grid.mesh.visible = gridOn && shape !== undefined;
    const { height } = pictureNow();
    const seen = grid.mesh.visible && height ? grid.zoom((2 * camera.position.distanceTo(controls.target) * HALF_VIEW_TAN) / height) : null;
    if (seen === square) return;
    square = seen;
    tellSquare?.(seen);
  }

  /** How wide the box is for its height. */
  let open = 1;
  /** The same for the free part's height: 1 with nothing along the bottom. */
  let openHigh = 1;
  /** The size the picture is made at, in CSS pixels, and the wait before it is made at another. */
  let made = { width: 0, height: 0 };
  let sizing: ReturnType<typeof setTimeout> | undefined;
  /** How big the box was when the picture was last pointed at it. */
  let sized = { width: 0, height: 0 };
  /** Makes the picture as big as the box. The graphics chip throws the old one away for it, so it is drawn at once. */
  const fitBox = () => {
    sizing = undefined;
    const { width, height } = boxSize;
    if (!live || !width || !height || filming) return;
    if (Math.abs((width * height) / (made.width * made.height || Infinity) - 1) > OTHER_SIZE) ease.again();
    made = { width, height };
    rays?.changed();
    renderer.setPixelRatio(screenPixels * sharpness(gradedNow()));
    renderer.setSize(width, height, false);
    if (model) drawAll();
  };
  /**
   * The box changed its size. A picture of a new size is slow to make, so while you pull a window's edge the old
   * one stays and fills the box: the camera already sees the box's own shape, so nothing in it looks stretched.
   */
  const resize = () => {
    boxSize = { width: container.clientWidth, height: container.clientHeight };
    const { width, height } = boxSize;
    if (!width || !height || filming) return;
    rays?.changed();
    // The frame that your hand took the camera out of goes with the box: `steer` gives its own a new one.
    if (framed && !steering) framed = inBoxOf(framed, sized, boxSize);
    sized = boxSize;
    look();
    refit();
    clearTimeout(sizing);
    if (made.width === 0) return fitBox();
    sizing = setTimeout(fitBox, SIZED_MS);
    if (model) drawAll();
  };
  Object.assign(renderer.domElement.style, { width: "100%", height: "100%" });

  /** A card that leaves no room beside it lies over the model: the whole box counts as free. */
  const besideCards = () => ({
    ...(boxSize.width - covered.left - covered.right >= LEAST_FREE ? covered : { left: 0, right: 0 }),
    bottom: boxSize.height - covered.bottom >= LEAST_FREE ? covered.bottom : 0,
  });

  /**
   * The rectangle of the box the camera's whole picture fills now: the free part's, between the cards,
   * so the middle of the view is the middle of the free part and a model turns around that point. Or the
   * frame `steer` holds it in, or one on the way between the two.
   */
  function pictureNow(): Frame {
    const free = pictureBeside(boxSize, shown);
    if (framed) return arriving ? betweenFrames(arriving.picture, framed, easeInOut(arriving.done)) : framed;
    return widening ? betweenFrames(widening.from, free, easeInOut(widening.done)) : free;
  }

  /** Points the camera's picture at its rectangle of the box, or at the whole box for a film. */
  function look() {
    const { width, height } = filming ?? boxSize;
    if (!width || !height) return;
    const picture = filming ? { left: 0, top: 0, width, height } : pictureNow();
    camera.setViewOffset(...viewOffset(picture, { width, height }));
    const { left, right, bottom } = shown;
    open = (width - left - right) / (height + bottom);
    openHigh = (height - bottom) / (height + bottom);
    // What you drag stays under the pointer: the controls take the picture to be as high as the box.
    controls.panSpeed = height / picture.height;
    viewed = true;
  }

  /**
   * A free part that changed shape needs a new fit. A model that turns by itself keeps the side it
   * shows, and a camera that is yours stays put. A glide that is under way keeps going, to the new
   * fit: a card that opens while the camera glides to a view must not make it jump there.
   */
  function refit() {
    if (!shape || yours) return;
    const at = glide?.to ?? { position: camera.position, target: controls.target };
    standBack(roomToTurn ? at.position.clone().sub(at.target).normalize() : facing, "keep");
  }

  /** Moves the view a step toward the free part, unless the camera is yours. Says whether it moved. */
  function follow(seconds: number): boolean {
    const wanted = besideCards();
    if (yours || sameCover(shown, wanted)) return false;
    // At once for someone who asked for less motion, and before there is a model.
    const jump = still || !shape;
    shown = jump ? { ...wanted } : { left: toward(shown.left, wanted.left, seconds), right: toward(shown.right, wanted.right, seconds), bottom: toward(shown.bottom, wanted.bottom, seconds) };
    look();
    refit();
    return !jump;
  }

  const watch = new ResizeObserver(resize);
  watch.observe(container);
  resize();

  /** Stands the sun and the fill light around the model, sized to it. */
  function placeLights() {
    const { centre, radius } = shape!;
    key.position.copy(centre).addScaledVector(sunFrom, radius * 3);
    key.target.position.copy(centre);
    Object.assign(key.shadow.camera, { left: -radius, right: radius, top: radius, bottom: -radius, near: radius * 0.1, far: radius * 6 });
    key.shadow.camera.updateProjectionMatrix();
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = radius * 0.001;
    fill.position.copy(centre).addScaledVector(fillFrom, radius * 2);
  }

  /** The corners of the parts that show, or of every part while all are hidden: a view always frames something. */
  function shownCorners(): Vector3[] {
    const shown = partCorners(model!, shownHiding);
    return shown.length ? shown : partCorners(model!, shownHiding, true);
  }

  /** What the camera sees of the parts that show from `facing`. */
  function seenFacing(): Seen {
    const { centre } = shape!;
    if (facing.equals(CAMERA_FROM)) return (shape!.fromStart ??= seenFrom(shownCorners(), centre, CAMERA_FROM));
    facingSeen ??= seenFrom(shownCorners(), centre, facing);
    return facingSeen;
  }

  /** How high the floor lies in the scene: where someone picked it, or at the model's lowest point. */
  const floorHeight = () => ground ?? shape!.box.min.z;
  /** Puts the floor, its shadow, the grid and the factory under the model, sized to it. */
  function placeFloor() {
    const { box, centre, radius } = shape!;
    const z = floorHeight();
    floor.scale.setScalar(radius * 8);
    floor.position.set(centre.x, centre.y, z - radius * UNDER.shadow);
    disc.mesh.scale.setScalar(radius * DISC_RADIUSES);
    disc.mesh.position.set(centre.x, centre.y, z - radius * UNDER.disc);
    grid.place(centre, z - radius * UNDER.grid, radius);
    const factoryFloor = z - radius * UNDER.factory;
    factory.place(new Vector3(box.min.x, box.min.y, factoryFloor), new Vector3(box.max.x, box.max.y, factoryFloor));
    const size: [number, number] = [box.max.x - box.min.x, box.max.y - box.min.y];
    if (size[0] !== footprint?.[0] || size[1] !== footprint[1]) tellFootprint?.((footprint = size));
    dirty = true;
  }

  /**
   * Puts the lights, the floor and the camera around the model, sized to it. The camera looks from
   * `from`: `facing`, until the model has turned by itself. With `smooth` it glides there, unless
   * you asked for less motion.
   */
  function frameModel(from: Vector3, smooth = false) {
    setAround();
    standBack(from, smooth);
  }

  /** Puts the lights, the floor and the haze around the model, sized to it. */
  function setAround() {
    placeLights();
    placeFloor();
    haze.near = Math.max(shape!.radius * 6, FACTORY.clear);
    haze.far = haze.near + FACTORY.fade;
  }

  /**
   * Stands the camera back until the whole model is in the free part of the box, looking from `from`. Only
   * the camera moves, so the shadow stays. With "keep", a glide under way goes there instead.
   */
  function standBack(from: Vector3, smooth: boolean | "keep") {
    const { box, centre, radius } = shape!;
    const { distance, shift } = fit(roomToTurn ? seenFrom(sweptCorners(box, centre), centre, from) : seenFacing(), VIEW_TAN * open, VIEW_TAN * openHigh);
    controls.minDistance = radius * 0.05;
    farthest = distance * 4;
    // The view reaches behind the model and its floor from as far out as you can zoom. In a thin
    // strip beside a card the camera stands far back, so a fixed reach would cut the model off.
    camera.near = radius / 200;
    ownReach = Math.max(radius * 40, farthest + radius * 4);
    reach();
    const target = centre.clone().add(shift);
    moveTo(target, target.clone().addScaledVector(from, distance), smooth);
  }

  /**
   * Sends the camera to `position`, looking at `target`. With `smooth` it glides there in `seconds`,
   * unless you asked for less motion. With "keep", a glide under way turns toward the new end and
   * goes on as far as it got, and with none the camera jumps there.
   */
  function moveTo(target: Vector3, position: Vector3, smooth: boolean | "keep", seconds = GLIDE_SECONDS) {
    if (smooth === "keep") {
      if (glide) {
        glide.to = { target, position };
        return;
      }
      smooth = false;
    }
    glide = smooth && !still ? { from: { target: controls.target.clone(), position: camera.position.clone() }, to: { target, position }, done: 0, seconds } : undefined;
    if (!glide) {
      controls.target.copy(target);
      camera.position.copy(position);
      controls.update();
    }
    viewed = true;
  }

  /**
   * Lets the camera stand `distance` from what it looks at, which the whole model's limits may not
   * allow: closer, for a small part, or farther, for a pose saved far out. You can then zoom in to
   * half of it and out to at least it, and the view still reaches past the model from there.
   */
  function allow(distance: number) {
    const { radius } = shape!;
    controls.minDistance = Math.min(radius * 0.05, distance / 2);
    camera.near = Math.min(radius / 200, distance / 20);
    farthest = Math.max(farthest, distance);
    ownReach = Math.max(ownReach, farthest + radius * 4);
    reach();
  }

  /**
   * Gets the camera ready to be framed anew: a drag that still coasts ends, and the picture is
   * pointed at the free part of the box as it is now. A camera that looks from `from` may stay
   * under the floor, if that is where it looks from.
   */
  function ready(from: Vector3) {
    if (steering && framed) takeOver();
    widen();
    // Else it would move the view that is framed next.
    endCoast();
    // Set once the drag is finished, so a camera under the floor glides up from where it is.
    letLow(from);
    shown = { ...besideCards() };
    look();
  }

  /**
   * Lets the camera look from `from`, a direction that may lie under the floor. Only a view from below
   * goes there. A level view, such as Front, goes down to it, and a drag from there stops at it.
   */
  function letLow(from: Vector3) {
    if (!belowFloor && from.z < Math.cos(LOWEST)) controls.maxPolarAngle = from.z < 0 ? Math.PI : Math.PI / 2;
  }

  /** Stands the camera a share `t` of the way between two places: it turns around the target and comes closer or goes farther at once. */
  function standBetween(from: Place, to: Place, t: number) {
    const away = (at: Place) => at.position.clone().sub(at.target);
    const [start, end] = [away(from), away(to)];
    const distance = start.length() + (end.length() - start.length()) * t;
    controls.target.lerpVectors(from.target, to.target, t);
    camera.position.copy(controls.target).addScaledVector(turnToward(start.normalize(), end.normalize(), t), distance);
    camera.lookAt(controls.target);
    viewed = true;
  }

  /** Moves the camera a step along its glide. */
  function glideOn(seconds: number) {
    const going = glide!;
    going.done = Math.min(1, going.done + seconds / going.seconds);
    standBetween(going.from, going.to, easeInOut(going.done));
    if (going.done < 1) return;
    glide = undefined;
    // An arrow is as thick as the camera stands far from it.
    pose();
    controls.update();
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

  /** Settles once the scene asked for last shows, or can't be read. */
  let lit = Promise.resolve();
  function lightWith(name: SceneName) {
    lit = showScene(name).catch(() => undefined);
  }

  /** Puts the scene behind the machine, or nothing. */
  function back() {
    scene.background = laidOut ? factory.haze : backdrop ? scene.environment : null;
    scene.fog = laidOut ? haze : null;
    dirty = true;
  }
  /** How far the camera may go, and how far it sees: to the machine's far side, and while the factory shows, as far as its haze. */
  function reach() {
    controls.maxDistance = farthest;
    camera.far = laidOut ? Math.max(ownReach, haze.far) : ownReach;
    camera.updateProjectionMatrix();
  }

  /**
   * Measures the model as it was drawn, wherever the cycle has its parts now, after its upright turn and
   * its turn to the front, which the box must see. The box holds the hidden parts too, so the floor never
   * moves when a part hides, unless those are gone.
   */
  function measure() {
    if (!model) return;
    facingSeen = undefined;
    const gone = keysOf(hiddenGone ? hidden : []);
    const left = gone.size > 0 ? partCorners(model, { ...hiding, hides: (piece) => gone.has(pieceKey(piece)) }, false, moving.drawnAt) : [];
    const box = new Box3().setFromPoints(left.length > 0 ? left : partCorners(model, hiding, true, moving.drawnAt));
    shape = { box, centre: box.getCenter(new Vector3()), radius: box.getSize(new Vector3()).length() / 2 || 1 };
    placeCut();
  }

  /** Frames the whole model from `from`, the starting side unless given, in the free part of the box as it is now. */
  function aim(from = CAMERA_FROM, smooth = false) {
    if (!facing.equals(from)) {
      facing.copy(from);
      facingSeen = undefined;
    }
    yours = false;
    ready(from);
    if (shape) frameModel(facing, smooth);
  }

  /** The corners of the space from `low` to `high`, in metres in the machine's own frame, in the scene. */
  function spaceCorners(low: readonly number[], high: readonly number[]): Vector3[] {
    upright.updateMatrixWorld();
    const corners: Vector3[] = [];
    for (const x of [low[0], high[0]]) for (const y of [low[1], high[1]]) for (const z of [low[2], high[2]]) corners.push(new Vector3(x, y, z).applyMatrix4(upright.matrixWorld));
    return corners;
  }

  /**
   * Finds the parts between the camera and what is looked at, from where the camera stands now, and
   * draws them see-through. Every part is solid while it looks, so each one in the way is met.
   */
  function lookThrough() {
    seeAgain = false;
    if (!model || !parts) return;
    if (stepGlass) return showSeeing(stepGlass);
    if (!seeTarget) return;
    hiding.apply(parts, hidden);
    model.updateWorldMatrix(true, true);
    const around = "paths" in seeTarget ? new Box3() : new Box3().setFromPoints(spaceCorners(seeTarget.low, seeTarget.high));
    showSeeing(blocking(camera.position, "paths" in seeTarget ? seeTarget.paths : [], around, cut.planes));
  }

  /**
   * The parts in the way, seen from `from`, of the parts at `paths`, or of the box `around` when none
   * of them shows. What is looked at, the marked parts and the hidden ones stay solid: the rays go
   * through them, and through what `planes` cut away. Every other part must be solid, and the model's places up to date.
   */
  function blocking(from: Vector3, paths: readonly string[], around: Box3, planes: readonly Plane[] = []): string[] {
    const looked = paths.flatMap((path) => parts!.piecesOf(path)).filter((piece) => !hiding.hides(piece));
    const box = looked.length > 0 ? new Box3().setFromPoints(pieceCorners(looked, hiding)) : around;
    const kept = new Set([...looked, ...markedPaths().flatMap((path) => parts!.piecesOf(path))].map(pieceKey));
    return inTheWay(model!, parts!, from, box, (piece) => hiding.hides(piece) || kept.has(pieceKey(piece)), planes);
  }

  /** Draws the parts `next` see-through, and tells who listens when they changed. */
  function showSeeing(next: readonly string[]) {
    const pieces = glassOf(next);
    const before = seeing;
    seeing = [...pieces.keys()];
    fadeToSeeing(pieces);
    if (!sameList(seeing, before)) tellSeeThrough?.(seeing);
  }

  /** The direction from what the camera looks at toward the camera, of length 1. */
  const lookingFrom = () => camera.position.clone().sub(controls.target).normalize();
  /** Frames the pieces of the parts at `paths` that show, or the whole model when none shows. */
  function fitPaths(paths: readonly string[], gentle = false) {
    if (!model || !parts || !shape) return;
    const pieces = shownPieces(paths);
    if (pieces.length === 0) return aim(lookingFrom(), true);
    model.updateWorldMatrix(true, true);
    fitCorners(pieceCorners(pieces, shownHiding), gentle);
  }
  /** Glides to frame the points `corners`, in the scene, from `from` (the side the camera looks from now), in the free part of the box. */
  function fitCorners(corners: Vector3[], gentle = false, from = lookingFrom()) {
    // Framed in the free part of the box, which `ready` points the picture at.
    ready(from);
    const { target, distance } = framing(corners, from);
    closeIn(target, from, distance, gentle);
  }

  /**
   * What the part at `path` belongs to, as you would name it: the biggest sub-assembly round it of up to `THING`
   * metres that holds none of `apart`, or the part itself. `known` keeps which are such things.
   */
  function thingOf(path: string, apart: readonly string[], known: Map<string, boolean>): string {
    const names = path.split("/");
    for (let depth = 2; depth < names.length; depth++) {
      const whole = names.slice(0, depth).join("/");
      if (!known.has(whole)) known.set(whole, !apart.some((one) => inside(one, whole)) && Math.max(...new Box3().setFromPoints(pieceCorners(shownPieces([whole]), shownHiding)).getSize(new Vector3())) <= THING);
      if (known.get(whole)) return whole;
    }
    return path;
  }

  /** The matrix that stands the machine in the scene, as it stands now. Only its own: a big machine has thousands of parts below it. */
  function standingAt(): Matrix4 {
    upright.updateWorldMatrix(true, false);
    return upright.matrixWorld;
  }

  /** `points`, in metres in the machine's own frame, in the scene. */
  function inScene(points: readonly (readonly number[])[]): Vector3[] {
    const machine = standingAt();
    return points.map((point) => new Vector3(point[0], point[1], point[2]).applyMatrix4(machine));
  }

  /** Where `point` of the scene falls on the box, in CSS pixels from its top left: null behind the camera. The camera's own place must be up to date. */
  function inBox(point: Vector3): Point | null {
    if (point.clone().applyMatrix4(camera.matrixWorldInverse).z >= 0) return null;
    const { width, height } = boxSize;
    const seen = point.clone().project(camera);
    return { x: ((seen.x + 1) / 2) * width, y: ((1 - seen.y) / 2) * height };
  }

  /** How much wider than high the whole box is, cards and all. */
  const wholeAspect = () => boxSize.width / (boxSize.height || 1);

  /**
   * What the camera looks at, and how far back it stands, to frame the points `corners` from `from`,
   * in the free part of the box as it is now, or in `within`: how wide and high that is, for a whole picture
   * that is 1 high. `room` is how much less of the view they fill than they could.
   */
  function framing(corners: Vector3[], from: Vector3, within?: readonly [number, number], room = PART_ROOM): { target: Vector3; distance: number } {
    const centre = new Box3().setFromPoints(corners).getCenter(new Vector3());
    return framingSeen(seenFrom(corners, centre, from), centre, within, room);
  }

  /** The same, of what the camera `seen` from there around `centre`. */
  function framingSeen(seen: Seen, centre: Vector3, within?: readonly [number, number], room = PART_ROOM): { target: Vector3; distance: number } {
    const [wide, high] = within ?? [open, openHigh];
    const { distance, shift } = fit(seen, (VIEW_TAN * wide) / room, (VIEW_TAN * high) / room);
    return { target: centre.clone().add(shift), distance };
  }

  /** The corners of the pieces of the parts at `paths` that show, or of the whole machine for no `paths`, where they stand now, in the scene. */
  function cornersOf(paths: readonly string[]): Vector3[] {
    model!.updateWorldMatrix(true, true);
    return paths.length ? pieceCorners(shownPieces(paths), shownHiding) : shownCorners();
  }

  /** Runs `run` with the cycle at each of `seconds`, then puts it back where it was, once: on a big machine, that takes the most time. */
  function posedAtEach<T>(seconds: readonly number[], run: () => T): T[] {
    const now = playhead;
    try {
      return seconds.map((second) => {
        playhead = second;
        pose();
        return run();
      });
    } finally {
      playhead = now;
      pose();
    }
  }
  /** Runs `run` with the cycle at `seconds`, then puts it back where it was. */
  const posedAt = <T>(seconds: number, run: () => T): T => posedAtEach([seconds], run)[0]!;

  /** Where a tour's camera stands to show the parts at `paths` from each of `sides`: see `shotOf`. */
  function shotsOf(paths: readonly string[], sides: readonly (readonly [number, number, number])[], seconds: readonly number[] = [], picture = wholeAspect()): (CameraPose | null)[] {
    const none = () => sides.map(() => null);
    if (!model || !parts || !shape) return none();
    upright.updateMatrixWorld();
    const corners = seconds.length > 0 ? posedAtEach(seconds, () => cornersOf(paths)).flat() : cornersOf(paths);
    if (corners.length === 0) return none();
    // Too small a space grows round its middle to the least a shot shows.
    const space = new Box3().setFromPoints(corners);
    const least = shape.radius * 2 * SHOT_LEAST;
    if (space.getSize(new Vector3()).length() < least) {
      const [middle, half] = [space.getCenter(new Vector3()), least / Math.sqrt(3) / 2];
      for (const x of [-half, half]) for (const y of [-half, half]) for (const z of [-half, half]) corners.push(middle.clone().add(new Vector3(x, y, z)));
    }
    if (paths.length > 0) {
      // Too long a space is cut to the most a shot shows across the floor, round its middle.
      space.setFromPoints(corners);
      const [middle, size] = [space.getCenter(new Vector3()), space.getSize(new Vector3())];
      const half = new Vector3(Math.min(size.x, shape.radius * 2 * SHOT_MOST), Math.min(size.y, shape.radius * 2 * SHOT_MOST), size.z).multiplyScalar(0.5);
      corners.splice(0, corners.length, ...[0, 1, 2, 3, 4, 5, 6, 7].map((at) => middle.clone().add(new Vector3(at & 1 ? half.x : -half.x, at & 2 ? half.y : -half.y, at & 4 ? half.z : -half.z))));
    }
    return sides.map((from) => {
      let side = leaning(new Vector3(...from).transformDirection(upright.matrixWorld));
      // A camera on a side stands low, as one beside the machine; one above stays above.
      const level = Math.hypot(side.x, side.y);
      if (paths.length > 0 && level > 1e-6 && side.z > 0) {
        const height = (SHOT_HEIGHT * Math.PI) / 180;
        side = new Vector3((side.x / level) * Math.cos(height), (side.y / level) * Math.cos(height), Math.sin(height));
      }
      const { target, distance } = framing(corners, side, [picture, 1], paths.length ? SHOT_PART_ROOM : 1);
      return poseIn(upright.matrixWorld, target.clone().addScaledVector(side, Math.max(distance, CLOSEST)), target);
    });
  }

  /** As `posedAt`, with every part solid but the hidden ones and those `apart` gives, for rays and the like that look for what is in the way. See-through parts turn see-through again after. */
  function solidAt<T>(seconds: number, run: () => T, apart: () => readonly string[] = () => []): T {
    try {
      // Solid before the cycle is posed: a hidden part stays where it hid, and one of those may move.
      allSolid = true;
      hideAll();
      return posedAt(seconds, () => {
        // The things that fade are drawn apart: here they stand as the others do.
        hiding.apply(parts!, [...hidden, ...apart()]);
        upright.updateMatrixWorld();
        model!.updateWorldMatrix(true, true);
        return run();
      });
    } finally {
      allSolid = false;
      applyHidden();
    }
  }

  /** Runs `run` with the cycle at `seconds` and only the parts at `paths` see-through, then puts all back as it was. */
  function withGlass<T>(seconds: number, paths: readonly string[], run: () => T): T {
    // A shade can't leave out a part, so each part casts its own shadow here.
    if (paths.length > 0 || borrowed) unshade();
    // Those that fade are drawn by `fading`, as ever.
    return solidAt(seconds, () => glassAs(paths, run), () => [...paths, ...fadedPaths]);
  }

  /** Runs `run` with glass on the parts at `paths` alone, in place of the view's own. Their own pieces must be hidden already. */
  function glassAs<T>(paths: readonly string[], run: () => T): T {
    try {
      glass.group.visible = false;
      pictureGlass.set(glassOf(paths), hiding.placeOf);
      return run();
    } finally {
      pictureGlass.clear();
      glass.group.visible = true;
    }
  }

  /** The pieces of the parts at `paths` that show. */
  const shownPieces = (paths: readonly string[]) => paths.flatMap((path) => parts!.piecesOf(path)).filter((piece) => !shownHiding.hides(piece));

  /** Glides the camera to look at `target` from `from`, `distance` away, and makes it yours, slower when `gentle`. Call `ready` first. */
  function closeIn(target: Vector3, from: Vector3, distance: number, gentle = false) {
    const away = Math.max(distance, CLOSEST);
    yours = true;
    allow(away);
    moveTo(target, target.clone().addScaledVector(from, away), true, gentle ? GENTLE_SECONDS : GLIDE_SECONDS);
  }

  /** Lets the picture out of its frame, if it is in one, to the free part of the box: it grows there, or jumps for someone who asked for less motion. */
  function widen() {
    if (!framed) return;
    widening = still ? undefined : { from: pictureNow(), done: 0 };
    framed = null;
    arriving = undefined;
  }

  /** Your hand takes the camera from `steer`: it stays where it stands, and its picture too. */
  function takeOver() {
    framed = pictureNow();
    arriving = undefined;
    steering = false;
    tellTaken?.();
  }

  /** How much farther off a camera shows as much in the free part of the box as in a picture that is `high` pixels high. */
  const fartherFrom = (high: number) => pictureBeside(boxSize, besideCards()).height / high;

  /** Glides back to the view before `steer`. One that was not yours is framed again, for the cards as they are now. */
  function goBack() {
    if (!viewBefore?.yours) return aim(facing.clone(), true);
    const { place, high } = viewBefore;
    const from = place.position.clone().sub(place.target);
    const distance = from.length();
    ready(from.divideScalar(distance));
    // Its picture may have been in a frame too, after your hand took the camera.
    closeIn(place.target, from, distance * fartherFrom(high));
  }

  /** Holds the camera at `next`, in the whole box, in its free part `beside` the cards or in a frame, or gives it back for null. */
  function steer(next: CameraPose | null, within: Frame | "beside" | null = null) {
    if (!model || !shape) return;
    const frame = within === "beside" ? null : within;
    if (!next) {
      if (!steering) return;
      steering = false;
      controls.enabled = true;
      return goBack();
    }
    if (!steering) {
      const { target, position } = glide?.to ?? { target: controls.target, position: camera.position };
      viewBefore = { place: { target: target.clone(), position: position.clone() }, high: pictureNow().height, yours };
    }
    glide = undefined;
    if (!steering || (framed === null) !== (frame === null)) {
      // Held anew, or in a frame from now on, or no longer in one.
      arriving = frame && !still ? { from: { target: controls.target.clone(), position: camera.position.clone() }, picture: pictureNow(), done: 0 } : undefined;
      widening = undefined;
      steering = true;
      yours = true;
      // In a frame the controls still hear your hand, which takes the camera.
      controls.enabled = frame !== null;
      shown = within ? { ...besideCards() } : { left: 0, right: 0, bottom: 0 };
      framed = frame;
      look();
    } else if (within === "beside" && !sameCover(shown, besideCards())) {
      shown = { ...besideCards() };
      look();
    } else if (arriving || !sameFrame(framed, frame)) {
      framed = frame;
      look();
    }
    const { position, target } = placeOf(standingAt(), next);
    if (arriving) standBetween(arriving.from, { target, position }, easeInOut(arriving.done));
    else if (!camera.position.equals(position) || !controls.target.equals(target)) {
      controls.target.copy(target);
      camera.position.copy(position);
      viewed = true;
    }
    if (arriving?.done === 1) {
      arriving = undefined;
      pose();
    }
    camera.lookAt(controls.target);
    steered.target.copy(controls.target);
    steered.position.copy(camera.position);
    const away = position.sub(target);
    allow(Math.max(away.length(), CLOSEST));
    if (frame) letLow(away.normalize());
  }

  function hiddenAs<T>(film: FilmHiding, run: () => T): T {
    const next = pathsOf(film);
    if (!model || !parts || sameList(next, hidden)) return run();
    const [before, outer] = [hidden, borrowed];
    try {
      hidden = next;
      borrowed = keysOf(next);
      applyHidden();
      return shades.aside(run);
    } finally {
      hidden = before;
      borrowed = outer;
      applyHidden();
    }
  }

  /** Draws the second picture once it is due: see `Stage.monitor`. The view itself must be drawn right after, over it. */
  function mirrorOn(small: Mirror, now: number) {
    if (dirty) small.changed = now;
    if (small.changed <= small.drawn || !small.pose || !model) return;
    const rests = now - small.changed >= REST_MS;
    if (!rests && (plain || lowered || now - small.drawn < MONITOR_EVERY)) return;
    const { canvas: into } = small.picture;
    // Drawn in a corner of the view's own canvas: another one would need the whole machine on the graphics chip twice.
    const scale = Math.min(screenPixels, canvas.width / into.clientWidth, canvas.height / into.clientHeight);
    const [width, height] = [Math.round(into.clientWidth * scale), Math.round(into.clientHeight * scale)];
    if (!width || !height) return;
    if (into.width !== width || into.height !== height) Object.assign(into, { width, height });
    // The last shadow may be of another moment, or of the machine cut, as the view then draws it again.
    dirty ||= cut.cut !== null;
    const { pose: at, picture, hiding: film } = small;
    // Where the film hides other parts than the view, `hiddenAs` has both draw their shadow anew.
    const drawn = () => {
      renderer.shadowMap.needsUpdate = dirty;
      drawFrom(at, picture);
    };
    /** Whether the view draws glass where the film hides the part. */
    const tooMuch = () => glass.held().some((path) => parts!.piecesOf(path).some((piece) => borrowed?.has(pieceKey(piece))));
    if (film) hiddenAs(film, () => (tooMuch() ? glassAs(glass.held(), drawn) : drawn()));
    else drawn();
    small.drawn = now;
  }

  /** Draws what a camera at `pose` sees, whole and without marks and handles, over all of `picture`, which is no bigger than the view's own canvas. The view itself must be drawn after, over it. */
  function drawFrom(pose: CameraPose, picture: CanvasRenderingContext2D) {
    const { width, height } = picture.canvas;
    const { position, target } = placeOf(standingAt(), pose);
    lens.near = Math.min(shape!.radius / 200, position.distanceTo(target) / 20);
    lens.far = camera.far;
    lens.aspect = width / height;
    lens.position.copy(position);
    lens.lookAt(target);
    lens.updateProjectionMatrix();
    const asides = [marks.group, faceMarker.group, moveArrow.group, cut.handle].filter((group) => group.visible);
    for (const group of asides) group.visible = false;
    if (laidOut) factory.facing(position);
    const ratio = renderer.getPixelRatio();
    try {
      // A film shows no cut.
      renderer.localClippingEnabled = false;
      renderer.setViewport(0, 0, width / ratio, height / ratio);
      renderer.setScissor(0, 0, width / ratio, height / ratio);
      renderer.setScissorTest(true);
      renderShaded(lens, height);
      // Read in the same task as the render: the canvas keeps no picture after it.
      picture.clearRect(0, 0, width, height);
      picture.drawImage(canvas, 0, canvas.height - height, width, height, 0, 0, width, height);
    } finally {
      renderer.localClippingEnabled = true;
      renderer.setScissorTest(false);
      renderer.setViewport(0, 0, canvas.width / ratio, canvas.height / ratio);
      if (laidOut) factory.facing(camera.position);
      for (const group of asides) group.visible = true;
      spoil();
    }
  }

/** Puts the model at `src` on the stage. */
async function show(src: string, sameMachine: boolean) {
    const ticket = ++loads;
    const newest = (made: Object3D) => {
      if (ticket === loads) return;
      drop(made);
      throw new Error("A newer model, or none, took this one's place while it loaded.");
    };
    const made = await loadModel(src);
    newest(made);
    // Each mesh, shared or not, is one draw call for the graphics chip.
    let drawings = 0;
    made.traverse((object) => {
      if (object instanceof Mesh) {
        object.castShadow = true;
        object.receiveShadow = true;
        drawings++;
      }
    });
    const index = indexParts(made);
    const dressed = materials;
    looks.apply(made, index, dressed);
    // The graphics chip builds the model's shaders beside the page, so the page never stops for
    // them. Drawing the model before they are built would make the page wait.
    await Promise.all([renderer.compileAsync(made, camera, scene), readyStyle(made)]);
    newest(made);
    // A choice or a cut made meanwhile changed only the model that was on the stage.
    if (materials !== dressed) looks.apply(made, index, materials);
    looks.clip(made, cut.cut ? cut.planes : null);
    const stood = standingOf(made, index);
    placeOnce(made);
    if (sameMachine && standing) farShapes.pair(standing, stood);
    else farShapes.forget();
    standing = stood;
    unshade();
    const old = model;
    if (old) {
      upright.remove(old);
      drop(old);
      dropCutShaders();
    }
    model = made;
    upright.add(model);
    parts = index;
    // Measured before anything hides: a hidden copy shrinks to a point.
    const sizes = index.sizes();
    hiding.forget();
    moving.forget();
    fading.forget();
    faded = fadedPaths = [];
    glass.clear();
    seeing = [];
    seeAgain = looking();
    trees = { built: false, building: false };
    if (seeTarget) buildTrees();
    if (filmHiding) hidden = pathsOf(filmHiding);
    hiding.apply(parts, hidden);
    if (cycle) {
      cycle = cycleFor(cycle.motion);
      dressCycle();
      pose();
      marks.follow();
      drawArrow();
    }
    tellSeeThrough?.(seeing);
    used = looks.used(model, parts);
    found();
    tellSizes?.(sizes);
    mark();
    measure();
    if (old && sameMachine) {
      refit();
      dirty = true;
    } else aim();
    return { drawings };
  }

  /** Draws one or more poses onto a 2D canvas and hands the context to `read` before restoring the camera. */
  function captureShots<T>(shots: readonly { pose: CameraPose; at: number }[], width: number, read: (picture: CanvasRenderingContext2D) => T): T[] {
    const { width: boxWidth, height: boxHeight } = boxSize;
    const picture = document.createElement("canvas").getContext("2d");
    if (!model || !shape || !boxWidth || !boxHeight || !picture) return [];
    const scale = Math.min(devicePixelRatio, 2);
    picture.canvas.width = Math.round(width * scale);
    picture.canvas.height = Math.round((width * scale * boxHeight) / boxWidth);
    const [position, quaternion, before] = [camera.position.clone(), camera.quaternion.clone(), { ...shown }];
    shown = { left: 0, right: 0, bottom: 0 };
    look();
    upright.updateMatrixWorld();
    const taken = shots.map((shot) =>
      posedAt(shot.at, () => {
        const placed = placeOf(upright.matrixWorld, shot.pose);
        camera.position.copy(placed.position);
        camera.lookAt(placed.target);
        allow(Math.max(placed.position.distanceTo(placed.target), CLOSEST));
        camera.updateMatrixWorld();
        renderer.shadowMap.needsUpdate = true;
        renderShaded(camera, canvas.height);
        // Read at once, in the same task as the render: the canvas keeps no picture after it.
        picture.clearRect(0, 0, picture.canvas.width, picture.canvas.height);
        picture.drawImage(renderer.domElement, 0, 0, picture.canvas.width, picture.canvas.height);
        return read(picture);
      }),
    );
    camera.position.copy(position);
    camera.quaternion.copy(quaternion);
    shown = before;
    look();
    spoil();
    return taken;
  }

  return {
    plain,
    load(src, sameMachine = false) {
      if (!sameMachine) ease.again();
      loading++;
      // A moment after the model shows, the page is quiet again.
      return show(src, sameMachine).finally(() => setTimeout(() => loading--, 1000));
    },
    watchCost(listener) {
      tellCost = listener;
      counted = { since: performance.now(), offered: 0, drawn: 0 };
    },
    resetView: () => aim(CAMERA_FROM, true),
    showWhole() {
      cutTo(null, true);
      aim(CAMERA_FROM, true);
    },
    fitView: () => aim(lookingFrom(), true),
    viewFrom: (side) => aim(directionOf(side), true),
    pose() {
      if (!model) return null;
      const { position, target } = glide?.to ?? { position: camera.position, target: controls.target };
      return { ...poseIn(standingAt(), position, target), ...(cut.cut && { cut: cut.cut }) };
    },
    viewNow() {
      const now = this.pose();
      if (!now || !framed) return now;
      const farther = fartherFrom(pictureNow().height);
      return { ...now, position: now.position.map((at, axis) => now.target[axis]! + (at - now.target[axis]!) * farther) as CameraPose["position"] };
    },
    goTo(pose) {
      if (!model || !parts || !shape) return;
      cutTo(pose.cut ?? null, true);
      upright.updateMatrixWorld();
      const { position, target } = placeOf(upright.matrixWorld, pose);
      const from = position.clone().sub(target);
      const distance = from.length();
      // A camera standing on the point it looks at faces no way.
      if (!(distance > 0)) return;
      from.divideScalar(distance);
      const pieces = shownPieces(pose.parts ?? []);
      if (pieces.length) {
        model.updateWorldMatrix(true, true);
        return fitCorners(pieceCorners(pieces, shownHiding), false, from);
      }
      ready(from);
      closeIn(target, from, distance);
    },
    viewOf(paths, from, cuts = false) {
      if (!model || !parts || !shape) return null;
      const pieces = shownPieces(paths);
      if (paths.length > 0 && pieces.length === 0) return null;
      model.updateWorldMatrix(true, true);
      upright.updateMatrixWorld();
      const side = leaning(new Vector3(...from).transformDirection(upright.matrixWorld));
      const corners = paths.length > 0 ? pieceCorners(pieces, shownHiding) : shownCorners();
      const { target, distance } = framing(corners, side, undefined, paths.length > 0 ? PART_ROOM : 1);
      const pose = poseIn(upright.matrixWorld, target.clone().addScaledVector(side, Math.max(distance, CLOSEST)), target);
      if (!cuts) return pose;
      const middle = new Box3().setFromPoints(corners).getCenter(new Vector3()).applyMatrix4(upright.matrixWorld.clone().invert());
      return { ...pose, cut: cutFacing(middle, from) };
    },
    viewsOfAll(sides) {
      if (!model || !shape) return null;
      model.updateWorldMatrix(true, true);
      upright.updateMatrixWorld();
      const corners = shownCorners();
      const centre = new Box3().setFromPoints(corners).getCenter(new Vector3());
      const looks = sides.map((from) => {
        const side = leaning(new Vector3(...from).transformDirection(upright.matrixWorld));
        return { side, seen: seenFrom(corners, centre, side) };
      });
      return () =>
        looks.map(({ side, seen }) => {
          const { target, distance } = framingSeen(seen, centre, undefined, 1);
          return poseIn(upright.matrixWorld, target.clone().addScaledVector(side, Math.max(distance, CLOSEST)), target);
        });
    },
    shotOf: (paths, from, seconds, picture) => shotsOf(paths, [from], seconds, picture)[0]!,
    shotsOf,
    steer: (pose, frame) => steer(pose, frame),
    watchTaken(listener) {
      tellTaken = listener;
    },
    eachFrame(listener) {
      frameListeners.add(listener);
      return () => void frameListeners.delete(listener);
    },
    monitor(into, pose = null, hiding = undefined) {
      if (!into) {
        mirror = undefined;
        return;
      }
      if (mirror?.picture.canvas !== into) {
        const picture = into.getContext("2d");
        mirror = picture ? { picture, pose: null, changed: 0, drawn: -1 } : undefined;
      }
      if (!mirror || !pose || (mirror.pose && samePose(mirror.pose, pose) && sameHiding(mirror.hiding, hiding))) return;
      Object.assign(mirror, { pose, hiding });
      mirror.changed = performance.now();
    },
    cameraOnScreen(pose) {
      if (!model || !shape) return null;
      camera.updateMatrixWorld();
      const { position, target } = placeOf(standingAt(), pose);
      const depth = -position.clone().applyMatrix4(camera.matrixWorldInverse).z;
      const size = shape.radius * 2;
      const clear = Math.min(1, (2 * position.distanceTo(camera.position)) / (size * DRAWN_CLEAR) - 1);
      const at = inBox(position);
      if (!at || clear <= 0) return null;
      // How wide what it sees is a metre in front of it, in pixels: the frame stands where it is neither too small to read nor too big.
      const wide = (FILM_SHAPE * pictureNow().height) / depth;
      const out = Math.min(DRAWN_CAMERA.most, Math.max(DRAWN_CAMERA.least, size * DRAWN_CAMERA.share * wide)) / wide;
      lens.position.copy(position);
      lens.lookAt(target);
      lens.updateMatrixWorld();
      const up = out * HALF_VIEW_TAN;
      const corners = [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([x, y]) => inBox(new Vector3(x! * up * FILM_SHAPE, y! * up, -out).applyMatrix4(lens.matrixWorld)));
      return corners.every((corner) => corner !== null) ? { at, target: inBox(target), corners, clear } : null;
    },
    film(width, height, options) {
      if (!model || !shape || filming) return null;
      const webgl = options?.webgl !== false;
      // The film's own clock, which the fades go by.
      let clock = performance.now();
      const was = { lowered, steering };
      playing = null;
      filming = { width, height };
      if (webgl) {
        // A film takes the time it needs, so it is never drawn coarser because this computer is slow.
        lowered = false;
        grade();
        renderer.setPixelRatio(1);
        renderer.setSize(width, height, false);
        look();
      }
      const step = (picture: FilmPicture) => {
        playhead = picture.playhead;
        pose();
        steer(picture.pose);
        if (seeAgain) lookThrough();
        // A fade that starts now starts at the picture before.
        fade(clock);
        clock += picture.after * 1000;
        fade(clock);
        placeAround();
      };
      return {
        canvas,
        draw(picture) {
          if (!live || !filming) return;
          step(picture);
          paint();
        },
        pose(picture, wide, high) {
          if (!live || !filming) return null;
          step(picture);
          camera.aspect = wide / high;
          camera.clearViewOffset();
          camera.updateProjectionMatrix();
          const snap = raysSnapshot(true);
          return snap ? { ...snap, width: wide, height: high } : null;
        },
        end() {
          if (!live || !filming) return;
          filming = null;
          if (webgl) {
            lowered = was.lowered;
            grade();
            // The picture has the film's size now: the box's own comes back at once.
            made = { width: 0, height: 0 };
            resize();
          } else if (made.width !== boxSize.width || made.height !== boxSize.height) {
            // The box changed its size meanwhile.
            resize();
          } else {
            look();
          }
          if (!was.steering) steer(null);
          tellPlayhead?.(playhead, false, movedGroups, fadingGroups);
        },
      };
    },
    onScreen(points) {
      camera.updateMatrixWorld();
      return inScene(points).map(inBox);
    },
    floorAt(at) {
      if (!model || !shape) return null;
      camera.updateMatrixWorld();
      aimAt({ clientX: at.x, clientY: at.y });
      const met = raycaster.ray.intersectPlane(floorPlane.set(UP, -floorHeight()), new Vector3());
      return met && met.distanceTo(shape.centre) < shape.radius * FLOOR_REACH ? met.applyMatrix4(standingAt().clone().invert()).toArray() : null;
    },
    floorUnder(point) {
      if (!model || !shape) return null;
      const machine = standingAt();
      return new Vector3(point[0], point[1], point[2]).applyMatrix4(machine).setZ(floorHeight()).applyMatrix4(machine.clone().invert()).toArray();
    },
    showPoints(points, { left, right, top, bottom }) {
      if (!model || !shape) return;
      const { width, height } = boxSize;
      const [wide, high] = [width - left - right, height - top - bottom];
      const corners = inScene(points);
      camera.updateMatrixWorld();
      const seen = corners.map(inBox);
      if (wide <= 0 || high <= 0 || seen.every((at) => at && at.x >= left && at.x <= width - right && at.y >= top && at.y <= height - bottom)) return;
      const from = lookingFrom();
      ready(from);
      const picture = pictureNow();
      const { target, distance } = framing(corners, from, [wide / picture.height, high / picture.height], 1);
      // The middle of the view is the middle of the picture: it moves aside by as much as the free part's middle lies off that.
      const metres = (2 * HALF_VIEW_TAN * distance) / picture.height;
      const [rightward, upward] = [UP.clone().cross(from).normalize(), new Vector3()];
      upward.crossVectors(from, rightward).normalize();
      target.addScaledVector(rightward, (picture.left + picture.width / 2 - left - wide / 2) * metres);
      target.addScaledVector(upward, (top + high / 2 - picture.top - picture.height / 2) * metres);
      closeIn(target, from, distance);
    },
    middleOf(paths) {
      if (!model || !parts) return null;
      const corners = cornersOf(paths);
      if (corners.length === 0) return null;
      upright.updateMatrixWorld();
      return new Box3().setFromPoints(corners).getCenter(new Vector3()).applyMatrix4(upright.matrixWorld.clone().invert()).toArray();
    },
    snapshots(shots, width, format = "image/png") {
      return captureShots(shots, width, (picture) => picture.canvas.toDataURL(format, 0.85));
    },
    async snapshotBlob(shot, width, format = "image/webp") {
      // The picture is kept, so it must not show the metal in the room of another machine, or nothing at all.
      await lit;
      if (renderer.getContext().isContextLost() || (blur && wanted && !scenes.has(wanted))) return null;
      const [blob] = captureShots([shot], width, (picture) => new Promise<Blob | null>((resolve) => picture.canvas.toBlob(resolve, format, 0.85)));
      return blob ?? null;
    },
    shotPicture({ pose: from, at, glass: through }, width) {
      const picture = document.createElement("canvas").getContext("2d");
      // Twice as fine as it shows, also on a plain screen: shrunk, its edges come out smooth.
      const scale = Math.min(2, canvas.width / width, (canvas.height * FILM_SHAPE) / width);
      if (!model || !shape || !picture || !(scale > 0)) return undefined;
      picture.canvas.width = Math.round(width * scale);
      picture.canvas.height = Math.floor((width * scale) / FILM_SHAPE);
      return withGlass(at, through ?? [], () => {
        renderer.shadowMap.needsUpdate = true;
        drawFrom(from, picture);
        return picture.canvas.toDataURL("image/png");
      });
    },
    fitPart: (path) => fitPaths([path]),
    fitParts: fitPaths,
    fitBox(low, high, gentle, from) {
      if (!model || !shape) return;
      upright.updateMatrixWorld();
      fitCorners(spaceCorners(low, high), gentle, from ? leaning(new Vector3(...from).transformDirection(upright.matrixWorld)) : lookingFrom());
    },
    fitCameras(poses, { left, right, top, bottom }) {
      if (!model || !shape || !boxSize.width) return false;
      const places = inScene(poses.map(({ position }) => position));
      camera.updateMatrixWorld();
      const inside = places.every((place) => {
        const at = inBox(place);
        return at !== null && at.x >= left && at.x <= boxSize.width - right && at.y >= top && at.y <= boxSize.height - bottom;
      });
      if (inside) return false;
      const from = lookingFrom();
      ready(from);
      const { target, distance } = framing([...cornersOf([]), ...places], from, undefined, CAMERAS_ROOM);
      closeIn(target, from, distance);
      return true;
    },
    watchView(listener) {
      tellView = listener;
      toldView = [];
      dirty = true;
    },
    setTurning(on) {
      controls.autoRotate = on && canTurn;
      if (controls.autoRotate && !roomToTurn) {
        roomToTurn = true;
        if (shape && !yours) frameModel(facing);
      }
      return controls.autoRotate;
    },
    setCovered(left, right = 0, bottom = 0) {
      covered = { left: Math.max(0, left), right: Math.max(0, right), bottom: Math.max(0, bottom) };
    },
    setPlacement(up, front) {
      const turn = turnOf({ up, front });
      if (upright.rotation.x === UPRIGHT[up] && upright.rotation.z === turn) return;
      upright.rotation.x = UPRIGHT[up];
      upright.rotation.z = turn;
      drawnUp.set(0, up === "y" ? 1 : 0, up === "z" ? 1 : 0);
      dressCycle();
      mark();
      measure();
      aim();
      pose();
    },
    cameraFrom() {
      const { x, y, z } = camera.position.clone().sub(controls.target).normalize();
      return [x, y, z];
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
      lightWith(light.scene);
      if (shape) placeLights();
      dirty = true;
    },
    setSelected(paths) {
      if (JSON.stringify(paths) === JSON.stringify(selected)) return;
      selected = paths;
      if (looking()) seeAgain = true;
      mark();
      found();
    },
    setMarked(paths) {
      alsoMarked = paths;
      if (looking()) seeAgain = true;
      mark();
    },
    setHidden(paths, gone = false) {
      ownHidden = paths;
      hiddenGone = gone;
      if (!filmHiding) hideAnew();
      if (!gone || !shape) return;
      measure();
      setAround();
    },
    setFilmHiding(next) {
      if (sameHiding(next, filmHiding)) return;
      filmHiding = next;
      hideAnew();
    },
    hiddenAs,
    seeThrough(target) {
      seeTarget = target;
      if (target) buildTrees();
      solidAgain();
    },
    setGlass(paths, from = "step") {
      if (paths) glassFrom.set(from, paths);
      else glassFrom.delete(from);
      stepGlass = glassFrom.size > 0 ? [...new Set([...glassFrom.values()].flat())] : null;
      solidAgain();
    },
    inTheWayOf(views) {
      if (!model || !parts) return [];
      buildTrees();
      const found = new Set<string>();
      for (const view of views) {
        solidAt(view.at, () => {
          const { position, target } = placeOf(upright.matrixWorld, view.pose);
          for (const path of blocking(position, view.paths, new Box3().setFromCenterAndSize(target, new Vector3().setScalar(LOOKED_AT)))) found.add(path);
        });
      }
      return [...found].slice(0, MOST_SEE_THROUGH);
    },
    fliesPast(poses, at) {
      if (!model || !parts) return false;
      return solidAt(at, () => {
        const places = poses.map((pose) => placeOf(upright.matrixWorld, pose));
        return fliesPast(placedIn(model!, hiding.hides), places, camera.up);
      });
    },
    walksInto(places, tall, at, apart = []) {
      if (!model || !parts) return [];
      return solidAt(at, () => {
        const way = inScene(places);
        const known = new Map<string, boolean>();
        const met = new Map<string, number>();
        for (const { piece, near } of walkedInto(placedIn(model!, hiding.hides), way, camera.up, tall)) {
          const path = parts!.pathOf(piece);
          if (path === undefined) continue;
          const thing = thingOf(path, apart, known);
          met.set(thing, Math.min(near, met.get(thing) ?? near));
        }
        return [...met].map(([path, near]) => ({ path, near })).sort((a, b) => a.near - b.near);
      });
    },
    clearWay(ways, at, { paths, open }, moving) {
      if (!model || !parts) return { way: 0, glass: [] };
      const [own, goes] = [keysOf(paths), keysOf(moving)];
      return solidAt(at, () => {
        const pieces = placedIn(model!, hiding.hides);
        const lenses = ways.map((poses) =>
          poses.map((pose) => {
            const { position, target } = placeOf(upright.matrixWorld, pose);
            const lens = camera.clone();
            // The tour fills the whole box, also while a card lies over a part of it now.
            lens.aspect = wholeAspect();
            lens.clearViewOffset();
            lens.position.copy(position);
            lens.lookAt(target);
            lens.updateMatrixWorld();
            return { camera: lens, target };
          }),
        );
        const seen = {
          looked: pieces.filter((piece) => own.has(pieceKey(piece))),
          others: pieces.filter((piece) => !own.has(pieceKey(piece))),
          moves: (piece: Piece) => goes.has(pieceKey(piece)),
          open,
        };
        const way = clearestWay(lenses, seen);
        const glass = new Set(inTheWayOf(lenses[way] ?? [], seen).flatMap((piece) => parts!.pathOf(piece) ?? []));
        return { way, glass: [...glass].slice(0, MOST_SEE_THROUGH) };
      });
    },
    watchSeeThrough(listener) {
      tellSeeThrough = listener;
      listener?.(seeing);
    },
    setMotion(motion, of) {
      const same = cycle !== null && motion !== null && cycleOfWhom === of && cycle.motion.fromProposal === motion.fromProposal;
      cycle = motion ? cycleFor(motion) : null;
      cycleOfWhom = of;
      dressCycle();
      drawArrow();
      playhead = same ? Math.min(playhead, cycle!.places.cycle) : 0;
      if (!same) playing = null;
      else if (playing?.until !== undefined) playing = { ...playing, until: undefined };
      pose();
      // Parts that no longer move went back where they were drawn: the mark goes with them.
      marks.follow();
      tellPlayhead?.(playhead, playing !== null, movedGroups, fadingGroups);
    },
    setPlayhead(seconds) {
      const next = Math.min(Math.max(seconds, 0), cycle?.places.cycle ?? 0);
      // Put past where it would stop, it stops there: it never goes back.
      if (playing?.until !== undefined && next >= playing.until) playing = null;
      // A tour that waits asks for the same moment each frame: the machine stands there already.
      if (next !== playhead) {
        playhead = next;
        pose();
      }
      tellPlayhead?.(playhead, playing !== null, movedGroups, fadingGroups);
    },
    play(speed, loop, until) {
      if (!cycle || cycle.places.cycle === 0) return;
      if (playhead >= cycle.places.cycle) playhead = 0;
      playing = { speed, loop, until: until !== undefined && until > playhead ? until : undefined };
      tellPlayhead?.(playhead, true, movedGroups, fadingGroups);
    },
    pause() {
      playing = null;
      tellPlayhead?.(playhead, false, movedGroups, fadingGroups);
    },
    watchPlayhead(listener) {
      tellPlayhead = listener;
      listener?.(playhead, playing !== null, movedGroups, fadingGroups);
    },
    setMaterials(next) {
      materials = next;
      if (!model || !parts) return;
      unshade();
      looks.apply(model, parts, materials);
      shade();
      // The things that fade are drawn again, in copies of their new materials.
      fading.forget();
      if (faded.length > 0) applyHidden();
      dirty = true;
    },
    setFactoryHandles(on) {
      factory.showHandles(on);
      dirty = true;
    },
    watchFactorySpace(listener) {
      tellSpace = listener;
    },
    watchMaterials(listener) {
      tellMaterials = listener;
      found();
    },
    setArrow(arrow) {
      arrowFor = arrow;
      drawArrow();
    },
    setPins(next) {
      pins.show(next);
      placePins();
      dirty = true;
    },
    watchMiddles(listener) {
      tellMiddles = listener;
      if (listener && cycle && measured && measured.model === model) listener(measured.middles, measured.boxes);
    },
    watchSizes(listener) {
      tellSizes = listener;
      if (listener && parts) listener(parts.sizes());
    },
    watchPick(listener) {
      tellPick = listener;
    },
    watchMenu(listener) {
      tellMenu = listener;
    },
    setGround(height) {
      ground = height;
      if (shape) placeFloor();
    },
    watchFacePick(watch) {
      tellFace = watch;
      hovered = undefined;
      // The search trees, a few at a time while the page is idle, so aiming at a face never waits for them.
      if (watch) buildTrees();
      // A pick's pulse plays on after the picking ends.
      if (!watch && !faceMarker.pulsing) faceUnder(null);
      fitsHere = null;
      canvas.style.cursor = restingCursor();
    },
    setBackdrop(next) {
      backdrop = next.scene;
      paper = next.paper ?? "#ffffff";
      // A handle you are dragging has moved the racks already.
      laidOut = next.factory && held && laidOut ? { ...next.factory, space: laidOut.space } : next.factory;
      disc.show(laidOut ? null : next.floor);
      factory.show(laidOut);
      reach();
      back();
    },
    setDark(next) {
      darkNow = next;
      floorShadow.opacity = next ? SHADOW.dark : SHADOW.light;
      grid.setDark(next);
      pins.setDark(next);
      cut.setDark(next);
      labels.setDark(next);
      dirty = true;
    },
    setQuality(next) {
      // A new choice gets a new try at high.
      if (gradedBy(next).preset !== gradedBy(quality).preset) lowered = false;
      quality = next;
      grade();
    },
    setStyle(next) {
      if (style === next) return;
      style = next;
      void readyStyle();
    },
    setRays(load, tell) {
      rays?.dispose();
      rays = load && tell && !plain ? createRaysView(container, load, raysPicture, tell) : undefined;
      // Under the pins and labels, over the live picture.
      if (rays) renderer.domElement.after(rays.canvas);
      dirty = true;
    },
    saveRays: () => rays?.save() ?? Promise.resolve(null),
    watchLevel(listener) {
      tellLevel = listener;
      if (listener) tellDrawn();
    },
    setGrid(on) {
      gridOn = on;
      dirty = true;
    },
    setArrows(size) {
      const scale = size && ARROW_SCALE[size];
      if (arrowScale === scale) return;
      arrowScale = scale;
      dressCycle();
      if (!scale) motionArrows.go([], () => undefined);
      pose();
      dirty = true;
    },
    setCut: (next) => cutTo(next),
    setCutHandle(on) {
      cut.grip(on);
      dirty = true;
    },
    prepareCut() {
      if (!model || cut.cut) return;
      const made = model;
      const standIns = looks.clippedStandIns(made, [new Plane()]);
      // The stand-ins before keep their shaders built until the new ones are. Built for a model
      // that went meanwhile, they go, and the ones of the model that shows now stay.
      void renderer.compileAsync(standIns.group, camera, scene).then(() => {
        if (!live || model !== made) return standIns.dispose();
        cutShaders?.dispose();
        cutShaders = standIns;
      });
    },
    watchCut(listener) {
      tellCut = listener;
    },
    cutAlong(face) {
      if (!model) return null;
      upright.updateMatrixWorld();
      return cutAlong(face.at, new Vector3(...face.normal), upright.matrixWorld);
    },
    faceAsDrawn(face) {
      if (!model) return null;
      model.updateWorldMatrix(true, false);
      const back = model.matrixWorld.clone().invert();
      const mm = (point: Vector3): Vec3 => point.clone().applyMatrix4(back).multiplyScalar(1000).toArray();
      return { normal: new Vector3(...face.normal).transformDirection(back).toArray(), at: mm(face.at), middle: mm(face.middle?.() ?? face.at) };
    },
    measure(paths) {
      if (!model || !parts) return null;
      return boxOf(model, parts, paths, drawnAt) ?? null;
    },
    setArrowChoices(choices) {
      arrowChoices = choices;
      dressCycle();
      pose();
      dirty = true;
    },
    setLabels(on) {
      if (labelsOn === on) return;
      labelsOn = on;
      dressCycle();
      placePins();
      dirty = true;
    },
    setBelowFloor(on) {
      belowFloor = on;
      // Turned off under the floor, the camera stays where it is, and stays above once you turn it up.
      if (on) controls.maxPolarAngle = Math.PI;
      else if (controls.getPolarAngle() <= LOWEST) controls.maxPolarAngle = LOWEST;
    },
    watchFootprint(listener) {
      tellFootprint = listener;
      if (footprint) listener?.(footprint);
    },
    watchSquare(listener) {
      tellSquare = listener;
      listener?.(square);
    },
    dispose() {
      live = false;
      letGo();
      loads++;
      cancelAnimationFrame(frame);
      clearTimeout(sizing);
      watch.disconnect();
      controls.dispose();
      if (model) looks.restore(model);
      dropCutShaders();
      rays?.dispose();
      rays = undefined;
      styles?.dispose();
      release(scene);
      for (const made of scenes.values()) made.dispose();
      blur?.dispose();
      key.shadow.dispose();
      marks.dispose();
      glass.dispose();
      pictureGlass.dispose();
      fading.dispose();
      unshade();
      shades.dispose();
      farShapes.forget();
      trees = { built: true, building: false };
      faceMarker.dispose();
      moveArrow.dispose();
      motionArrows.dispose();
      cut.dispose();
      pins.dispose();
      labels.dispose();
      grid.dispose();
      disc.dispose();
      factory.dispose();
      renderer.dispose();
      // Browsers keep only a few graphics contexts. Hand this one back now, not when it is collected.
      renderer.forceContextLoss();
      renderer.domElement.remove();
    },
  };
}

/** Software drawers that stand in when there is no graphics chip, such as in a virtual machine or over remote desktop. */
const NO_CHIP = /swiftshader|llvmpipe|softpipe|software|basic render/i;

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
