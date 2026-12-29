"use client";

import { type ArrowChoices, type ArrowSize, type FactoryLayout, type Light, litBy, type Materials, type Placement, type PlacementChange, type Quality, type SectionCut, type Side, type DrawnBox, type VisualStyle } from "@kinemate/schema";
import { type Ref, useEffect, useEffectEvent, useImperativeHandle, useMemo, useRef, useState } from "react";
import type { Floor } from "./floor-disc.ts";
import type { MoveArrow } from "./move-arrow.ts";
import type { Pin } from "./pins.ts";
import type { FoundMaterials } from "./part-materials.ts";
import type { FaceHit } from "./picking.ts";
import type { ShownMotion } from "./poses.ts";
import { type FaceKind, MM, pickedBy, sideToward } from "./placement.ts";
import type { RaysModule, RaysState } from "./rays-view.ts";
import { type Cost, createStage, type Drawn, type DrawnFace, MOST_WITHOUT_CHIP, type Stage } from "./stage.ts";

/** What a click on a face picks: the floor or the front of the machine, or where to cut it. */
export type PickKind = FaceKind | "cut" | "move";

/** What a face you clicked picked: a change to the placement, a cut, or the face itself as drawn, such as the way a part moves. */
export type FacePicked = PlacementChange | { cut: SectionCut } | { face: DrawnFace };

/** No arrow choices: every belt and group follows the rule. */
const NO_CHOICES: ArrowChoices = {};
/** No hidden parts. One list, so the default never looks like a change. */
const NOTHING: readonly string[] = [];
const NO_PINS: readonly Pin[] = [];

/** How far the preview is: opening the file, showing it, or the file couldn't be opened. */
export type PreviewState = "loading" | "ready" | "failed";

/**
 * What a page can ask of the preview it shows: see the same names on `Stage`. `frontInView` is the
 * side of the machine the camera looks at now, the nearest along the floor, or null while it looks
 * from more above or below than from the side.
 */
export type PreviewHandle = Pick<Stage, "resetView" | "showWhole" | "snapshots" | "snapshotBlob" | "fitView" | "viewFrom" | "watchView" | "pose" | "viewNow" | "goTo" | "viewOf" | "viewsOfAll" | "shotOf" | "shotsOf" | "steer" | "watchTaken" | "eachFrame" | "monitor" | "cameraOnScreen" | "onScreen" | "floorAt" | "floorUnder" | "showPoints" | "middleOf" | "shotPicture" | "film" | "inTheWayOf" | "fliesPast" | "walksInto" | "clearWay" | "fitPart" | "fitParts" | "fitBox" | "fitCameras" | "seeThrough" | "setGlass" | "setFilmHiding" | "hiddenAs" | "setPlayhead" | "play" | "pause" | "watchPlayhead" | "measure" | "saveRays"> & {
  frontInView(): Side | null;
  /** Where the cycle stands now, in seconds. */
  playhead(): number;
};

/**
 * A plain 3D preview of a packed model.glb: it fills its box, frames the whole model, and you can
 * turn it, move it and zoom. No selection and no settings. The box behind it shows through, so put
 * it on the page's stage. `dark` follows the page's theme. The element carries `data-state` and,
 * once ready, `data-drawings`: how many draw calls the model takes. `covered` is how many pixels of
 * the box's left side lie under a floating card, and `coveredRight` and `coveredBottom` the same
 * for its right side and bottom: the model is framed in the free part beside them.
 * Other things that open over the box cover the model and never move it. While `turning`, the
 * model turns slowly by itself, for a preview nobody is handling, and `data-turning` says so. It
 * stays still for a person who asked for less motion, and on a computer without a graphics chip.
 * In a browser that can't draw 3D at all, the state is "failed".
 *
 * With `far`, the simpler copy of the same machine, the preview is ready as soon as that one shows.
 * The full model then takes its place with the camera where it is, and `data-detail` goes from
 * "far" to "full". On a computer without a graphics chip a model of more than `triangles` stays on
 * the far copy: drawing the full one there would freeze the page.
 *
 * `light` is the light someone chose for the machine; what it leaves out is Kinemate's own.
 * `quality` is how fine it is drawn, chosen the same way. `onDrawn` hears the level the picture is
 * drawn at, whether the view lowered it by itself because the picture was slow, whether it is
 * the plain picture, and the style it is drawn in. `style` is how the machine is drawn: shaded, as an outline
 * or realistic. A computer without a graphics chip always draws shaded, and `data-style` says which one
 * shows. Ray traced draws realistic while anything moves; with `rays`, which loads the ray tracer, a ray traced
 * picture takes its place once the view rests, as `data-rays` and `onRays` say, with `paper` behind the machine where no
 * factory or room stands. The handle's `saveRays` gives that picture as a file. `materials` are the materials someone chose for parts or CAD colours; the rest
 * the CAD colour decides. `onMaterials` hears the CAD colours of the machine and of the selected part.
 * `onSizes` hears how big each part is, by its path: the longest side of its own box, in metres.
 *
 * `selected` are the paths of the parts and sub-assemblies that carry the selection mark, also in
 * `data-selected`. `marked` are the paths of parts that carry the same mark, such as one moving
 * group, counted in `data-marked`. With
 * `onPick`, a click on the model says which part is under the pointer, or null beside the machine.
 * `onMenu`, a right-click says which part, or null beside the machine, and where the pointer is.
 * `hidden` are the paths of parts, or sub-assemblies, that are not drawn: a click goes through them,
 * and Fit to screen leaves them out. `data-hidden` says how many paths are hidden. While a film
 * shows, what that leaves out is hidden in their place, counted in `data-film-hides`. The handle's
 * `seeThrough` draws the parts in front of what is looked at see-through, counted in
 * `data-see-through`.
 *
 * `motion` is the machine's cycle. The handle plays it (`play`, `pause`, `setPlayhead`, and
 * `watchPlayhead` to hear the time), and `data-moved` counts the groups that stand away from where
 * the drawing shows them at the playhead. `data-fading` counts the carried things drawn part
 * see-through, on their way out of the machine or back in.
 *
 * `data-footprint` is the floor plan the floor and the factory stand around, in mm along the
 * workspace's X and Y, such as "1200×400": the model's box as it stands, turned to its front.
 *
 * `placement` says how the machine stands: the axis of its drawing that is up, the side that is its
 * front, which faces the workspace's front (-Y), and the floor's height, where the floor, its
 * shadow, the grid and the factory stand. Without a floor height they stand at its lowest point.
 * While `pickFace` is given, a click on the model picks that kind of face instead of a part:
 * `onFacePick` hears the change it makes, a floor height or a front (see `pickedBy`), or a cut along
 * the face, or null when the face under the pointer can't be one. Before the click a marker shows the face under the
 * pointer, and `onFaceHover` and `data-face` ("fits" or "unfit") say whether it can be one.
 *
 * With `backdrop`, the scene that lights the machine shows behind it too, out of focus, in place of
 * the box behind the canvas. Not in the plain picture, which has no scene. `floor` is a round floor
 * under the machine, as in a photo studio. With `factory`, a factory hall built in 3D stands around
 * the machine, at real size, laid out so. With `factoryHandles`, round handles on its floor move
 * its racks as you drag them, and `onFactorySpace` hears the new space around the machine.
 *
 * With `grid`, the model stands on a floor grid at real distances from the workspace's origin, and
 * `onSquare` hears how wide its smallest squares are, in metres, as you zoom. With `belowFloor`, you
 * can turn the camera below the floor yourself; without it, only a view from below goes there.
 */
export function ModelPreview({
  src,
  far,
  triangles = 0,
  label,
  dark,
  placement,
  light,
  quality,
  style = "shaded",
  paper,
  rays,
  onRays,
  materials,
  onMaterials,
  onSizes,
  onDrawn,
  turning = false,
  covered = 0,
  coveredRight = 0,
  coveredBottom = 0,
  grid = false,
  arrows = null,
  arrowChoices = NO_CHOICES,
  cut = null,
  onCut,
  cutHandle = false,
  labels = false,
  belowFloor = false,
  backdrop = false,
  floor = null,
  factory = null,
  factoryHandles = false,
  onFactorySpace,
  selected = NOTHING,
  marked = NOTHING,
  hidden = NOTHING,
  gone = false,
  motion = null,
  motionOf,
  arrow = null,
  pins = NO_PINS,
  onMiddles,
  onPick,
  onMenu,
  pickFace,
  onFacePick,
  onFaceHover,
  onSquare,
  onState,
  onCost,
  className,
  ref,
}: {
  src: string;
  /** A simpler copy of the same machine, shown first. */
  far?: string;
  /** How many triangles the model at `src` has. */
  triangles?: number;
  label: string;
  dark: boolean;
  /** How the machine stands. The view stands it upright, with its front at the front: Z is up in every workspace. */
  placement: Placement;
  light?: Light;
  quality?: Quality;
  style?: VisualStyle;
  /** The colour of the paper behind a ray traced machine, as in a photo studio. */
  paper?: string;
  /** Loads the ray tracer, `@kinemate/viewer/rays`. Without it, ray traced shows as realistic. Give the same function each time. */
  rays?: () => Promise<RaysModule>;
  onRays?: (state: RaysState) => void;
  materials?: Materials;
  onMaterials?: (found: FoundMaterials) => void;
  onSizes?: (sizes: ReadonlyMap<string, number>) => void;
  onDrawn?: (drawn: Drawn) => void;
  turning?: boolean;
  covered?: number;
  /** The same for the box's right side. */
  coveredRight?: number;
  /** The same for the box's bottom, such as under the timeline. */
  coveredBottom?: number;
  grid?: boolean;
  /** Shows which way the cycle's belts and long moves go, as blue arrows of this size drawn from the motion. Null hides them. */
  arrows?: ArrowSize | null;
  /** The builder's choice of which belts and groups always or never show their arrow. */
  arrowChoices?: ArrowChoices;
  /** Where the machine is cut, in its own frame, or null for no cut. `data-cut` is there while it is. */
  cut?: SectionCut | null;
  /** Hears the cut each time it changes on the stage itself: you drag its handle, or go to a view. */
  onCut?: (cut: SectionCut | null) => void;
  /** Shows the cut's handle, to drag it with, while the page lets you set the cut. */
  cutHandle?: boolean;
  /** Shows the names of the cycle's belts, slides, turns and stations in 3D. */
  labels?: boolean;
  /** Lets you turn the camera below the floor. */
  belowFloor?: boolean;
  backdrop?: boolean;
  floor?: Floor | null;
  factory?: FactoryLayout | null;
  factoryHandles?: boolean;
  onFactorySpace?: (space: number) => void;
  selected?: readonly string[];
  marked?: readonly string[];
  hidden?: readonly string[];
  /** The hidden parts count for nothing: the floor and the light keep to the parts that show, as in a file the others are not in. */
  gone?: boolean;
  /** The machine's cycle, which the handle plays: `play`, `pause`, `setPlayhead` and `watchPlayhead`. */
  motion?: ShownMotion | null;
  /** Whose cycle `motion` is, such as a module and its revision: a cycle of another one starts again from the beginning. */
  motionOf?: string;
  /** The chosen step's move, shown as an arrow on its group: which way and how far. */
  arrow?: MoveArrow | null;
  /** Numbered pins on parts, such as those a chat points at. `data-pins` counts them. */
  pins?: readonly Pin[];
  /** Hears the middle and the box of each group of `motion` as drawn, in mm in the drawing's frame, once the model and the motion are both there. */
  onMiddles?: (middles: ReadonlyMap<string, readonly [number, number, number]>, boxes: ReadonlyMap<string, DrawnBox>) => void;
  /** `adds` while Shift is held: the part joins the selected ones, or leaves them. */
  onPick?: (path: string | null, adds: boolean) => void;
  onMenu?: (path: string | null, at: { x: number; y: number }) => void;
  pickFace?: PickKind;
  onFacePick?: (picked: FacePicked | null) => void;
  /** While a face is picked: whether the face under the pointer can be picked, or null off the model. */
  onFaceHover?: (fits: boolean | null) => void;
  onSquare?: (metres: number | null) => void;
  onState?: (state: PreviewState) => void;
  /** Gets what the view costs to draw, twice a second, while given. For a frame-rate counter. */
  onCost?: (cost: Cost) => void;
  className?: string;
  ref?: Ref<PreviewHandle>;
}) {
  const box = useRef<HTMLDivElement>(null);
  const stage = useRef<Stage>(null);
  const [target, setTarget] = useState({ src, far, triangles, token: 0 });
  if (target.src !== src || target.far !== far || target.triangles !== triangles) {
    setTarget({ src, far, triangles, token: target.token + 1 });
  }
  const [shown, setShown] = useState<{ token: number; state: PreviewState; drawings?: number; detail?: "far" | "full" }>({ token: -1, state: "loading" });
  const state = shown.token === target.token ? shown.state : "loading";
  const darkAtStart = useRef(dark);
  const [turns, setTurns] = useState(false);
  /** The floor plan the floor and the factory stand around, in mm along X and Y, such as "1200×400". */
  const [footprint, setFootprint] = useState<string>();

  useEffect(() => {
    // A browser that can't draw 3D makes no stage. The preview then says it failed, and the page around it stays.
    let made: Stage;
    try {
      made = createStage(box.current!, darkAtStart.current);
    } catch {
      return;
    }
    stage.current = made;
    return () => {
      made.dispose();
      stage.current = null;
    };
  }, []);

  useImperativeHandle(ref, () => ({
    resetView: () => stage.current?.resetView(),
    showWhole: () => stage.current?.showWhole(),
    fitView: () => stage.current?.fitView(),
    viewFrom: (side) => stage.current?.viewFrom(side),
    watchView: (listener) => stage.current?.watchView(listener),
    pose: () => stage.current?.pose() ?? null,
    viewNow: () => stage.current?.viewNow() ?? null,
    goTo: (pose) => stage.current?.goTo(pose),
    fitCameras: (poses, area) => stage.current?.fitCameras(poses, area) ?? false,
    viewOf: (paths, from, cuts) => stage.current?.viewOf(paths, from, cuts) ?? null,
    viewsOfAll: (sides) => stage.current?.viewsOfAll(sides) ?? null,
    shotOf: (paths, from, seconds, picture) => stage.current?.shotOf(paths, from, seconds, picture) ?? null,
    shotsOf: (paths, sides, seconds) => stage.current?.shotsOf(paths, sides, seconds) ?? sides.map(() => null),
    steer: (pose, frame) => stage.current?.steer(pose, frame),
    watchTaken: (listener) => stage.current?.watchTaken(listener),
    eachFrame: (listener) => stage.current?.eachFrame(listener) ?? (() => undefined),
    monitor: (canvas, pose, hiding) => stage.current?.monitor(canvas, pose, hiding),
    cameraOnScreen: (pose) => stage.current?.cameraOnScreen(pose) ?? null,
    onScreen: (points) => stage.current?.onScreen(points) ?? points.map(() => null),
    showPoints: (points, beside) => stage.current?.showPoints(points, beside),
    floorAt: (at) => stage.current?.floorAt(at) ?? null,
    floorUnder: (point) => stage.current?.floorUnder(point) ?? null,
    middleOf: (paths) => stage.current?.middleOf(paths) ?? null,
    snapshots: (shots, width, format) => stage.current?.snapshots(shots, width, format) ?? [],
    snapshotBlob: (shot, width, format) => stage.current?.snapshotBlob(shot, width, format) ?? Promise.resolve(null),
    shotPicture: (shot, width) => stage.current?.shotPicture(shot, width),
    film: (width, height, options) => stage.current?.film(width, height, options) ?? null,
    fitPart: (path) => stage.current?.fitPart(path),
    fitParts: (paths, gentle) => stage.current?.fitParts(paths, gentle),
    fitBox: (low, high, gentle, from) => stage.current?.fitBox(low, high, gentle, from),
    seeThrough: (target) => stage.current?.seeThrough(target),
    setGlass: (paths, from) => stage.current?.setGlass(paths, from),
    setFilmHiding(hiding) {
      stage.current?.setFilmHiding(hiding);
      if (hiding) box.current?.setAttribute("data-film-hides", `${hiding.hides.length}`);
      else box.current?.removeAttribute("data-film-hides");
    },
    hiddenAs: (hiding, run) => (stage.current ? stage.current.hiddenAs(hiding, run) : run()),
    inTheWayOf: (views) => stage.current?.inTheWayOf(views) ?? [],
    fliesPast: (poses, at) => stage.current?.fliesPast(poses, at) ?? false,
    walksInto: (places, tall, at, apart) => stage.current?.walksInto(places, tall, at, apart) ?? [],
    clearWay: (ways, at, looked, moving) => stage.current?.clearWay(ways, at, looked, moving) ?? { way: 0, glass: [] },
    setPlayhead: (seconds) => stage.current?.setPlayhead(seconds),
    play: (speed, loop, until) => stage.current?.play(speed, loop, until),
    pause: () => stage.current?.pause(),
    measure: (paths) => stage.current?.measure(paths) ?? null,
    watchPlayhead: (listener) => {
      playheadListener.current = listener;
      listener?.(...lastPlayhead.current);
    },
    frontInView: () => (stage.current ? sideToward(stage.current.cameraFrom(), placement) : null),
    playhead: () => lastPlayhead.current[0],
    saveRays: () => stage.current?.saveRays() ?? Promise.resolve(null),
  }));
  useEffect(() => stage.current?.setDark(dark), [dark]);
  useEffect(() => stage.current?.setMotion(motion, motionOf), [motion, motionOf]);
  useEffect(() => stage.current?.setArrow(arrow), [arrow]);
  useEffect(() => stage.current?.setPins(pins), [pins]);
  /** The playhead as the stage last told it, and who else hears it, through the handle. */
  const lastPlayhead = useRef<[number, boolean, number, number]>([0, false, 0, 0]);
  const playheadListener = useRef<(seconds: number, playing: boolean, moved: number, fading: number) => void>(undefined);
  useEffect(() => {
    const made = stage.current;
    made?.watchPlayhead((seconds, plays, moved, fading) => {
      lastPlayhead.current = [seconds, plays, moved, fading];
      // Written straight on the box: it changes every frame while the cycle plays, and nothing else on the page needs it.
      if (moved) box.current?.setAttribute("data-moved", String(moved));
      else box.current?.removeAttribute("data-moved");
      if (fading) box.current?.setAttribute("data-fading", String(fading));
      else box.current?.removeAttribute("data-fading");
      playheadListener.current?.(seconds, plays, moved, fading);
    });
    return () => made?.watchPlayhead();
  }, []);
  const { up, front, floor: height } = placement;
  useEffect(() => stage.current?.setPlacement(up, front), [up, front]);
  const lit = useMemo(() => litBy(light), [light]);
  useEffect(() => stage.current?.setLight(lit), [lit]);
  useEffect(() => stage.current?.setQuality(quality ?? {}), [quality]);
  useEffect(() => stage.current?.setStyle(style), [style]);
  const tracing = style === "raytraced" ? rays : undefined;
  const tellRays = useEffectEvent((state: RaysState) => {
    if (state.state === "off") box.current?.removeAttribute("data-rays");
    else box.current?.setAttribute("data-rays", state.state === "shown" && state.share === 1 ? "done" : state.state);
    onRays?.(state);
  });
  useEffect(() => {
    if (!tracing) return;
    stage.current?.setRays(tracing, tellRays);
    return () => stage.current?.setRays();
  }, [tracing]);
  useEffect(() => stage.current?.setMaterials(materials ?? {}), [materials]);
  useEffect(() => {
    stage.current?.watchMaterials(onMaterials);
    return () => stage.current?.watchMaterials();
  }, [onMaterials]);
  useEffect(() => {
    stage.current?.watchSizes(onSizes);
    return () => stage.current?.watchSizes();
  }, [onSizes]);
  useEffect(() => {
    stage.current?.watchLevel((drawn) => {
      box.current?.setAttribute("data-style", drawn.style);
      onDrawn?.(drawn);
    });
    return () => stage.current?.watchLevel();
  }, [onDrawn]);
  useEffect(() => {
    stage.current?.watchCost(onCost);
    return () => stage.current?.watchCost();
  }, [onCost]);
  useEffect(() => setTurns(stage.current?.setTurning(turning) ?? false), [turning]);
  useEffect(() => stage.current?.setCovered(covered, coveredRight, coveredBottom), [covered, coveredRight, coveredBottom]);
  useEffect(() => {
    stage.current?.watchMiddles(onMiddles && ((middles, boxes) => onMiddles(new Map([...middles].map(([id, at]) => [id, [at.x, at.y, at.z] as const])), boxes)));
    return () => stage.current?.watchMiddles();
  }, [onMiddles]);
  useEffect(() => stage.current?.setGrid(grid), [grid]);
  useEffect(() => stage.current?.setArrows(arrows), [arrows]);
  useEffect(() => stage.current?.setArrowChoices(arrowChoices), [arrowChoices]);
  useEffect(() => stage.current?.setCut(cut), [cut]);
  useEffect(() => stage.current?.setCutHandle(cutHandle), [cutHandle]);
  // Picking a face for a cut, or setting one: its shaders get built meanwhile.
  useEffect(() => {
    if (pickFace === "cut" || cutHandle) stage.current?.prepareCut();
  }, [pickFace, cutHandle]);
  useEffect(() => {
    stage.current?.watchCut(onCut);
    return () => stage.current?.watchCut();
  }, [onCut]);
  useEffect(() => stage.current?.setLabels(labels), [labels]);
  useEffect(() => stage.current?.setBelowFloor(belowFloor), [belowFloor]);
  // By value: a page may hand a new floor of the same look at each render.
  const floorKey = floor && JSON.stringify(floor);
  const factoryKey = factory && JSON.stringify(factory);
  useEffect(
    () => stage.current?.setBackdrop({ scene: backdrop, floor: floorKey ? (JSON.parse(floorKey) as Floor) : null, factory: factoryKey ? (JSON.parse(factoryKey) as FactoryLayout) : null, paper }),
    [backdrop, floorKey, factoryKey, paper],
  );
  useEffect(() => stage.current?.setFactoryHandles(factoryHandles), [factoryHandles]);
  useEffect(() => {
    stage.current?.watchFactorySpace(onFactorySpace);
    return () => stage.current?.watchFactorySpace();
  }, [onFactorySpace]);
  // By value: a page may hand a new list of the same paths at each render.
  const selectedKey = JSON.stringify(selected);
  useEffect(() => stage.current?.setSelected(JSON.parse(selectedKey) as string[]), [selectedKey]);
  useEffect(() => stage.current?.setMarked(marked), [marked]);
  const hiddenKey = hidden.join("\n");
  useEffect(() => stage.current?.setHidden(hiddenKey ? hiddenKey.split("\n") : [], gone), [hiddenKey, gone]);
  useEffect(() => {
    stage.current?.watchPick(onPick);
    return () => stage.current?.watchPick();
  }, [onPick]);
  useEffect(() => {
    stage.current?.watchMenu(onMenu);
    return () => stage.current?.watchMenu();
  }, [onMenu]);
  useEffect(() => stage.current?.setGround(height === undefined ? null : height / MM), [height]);
  // Effect events read the newest props, so a new render never starts the picking again, which
  // would drop the marker under the pointer.
  const picked = (face: FaceHit): FacePicked | null => {
    if (pickFace === "move") {
      const drawn = stage.current?.faceAsDrawn(face);
      return drawn ? { face: drawn } : null;
    }
    if (pickFace !== "cut") return pickFace ? pickedBy(pickFace, face, { up, front }) : null;
    const made = stage.current?.cutAlong(face);
    return made ? { cut: made } : null;
  };
  const pickedFace = useEffectEvent((face: FaceHit) => onFacePick?.(picked(face)));
  // Every face shows the way a part moves: the middle of the face is worked out only once it is clicked.
  const faceFits = useEffectEvent((face: FaceHit) => pickFace === "move" || picked(face) !== null);
  const [faceHere, setFaceHere] = useState<boolean | null>(null);
  const overFace = useEffectEvent((fits: boolean | null) => {
    setFaceHere(fits);
    onFaceHover?.(fits);
  });
  const picksFace = pickFace !== undefined && onFacePick !== undefined;
  useEffect(() => {
    if (!picksFace) return;
    stage.current?.watchFacePick({ pick: pickedFace, fits: faceFits, hover: overFace });
    return () => {
      stage.current?.watchFacePick();
      setFaceHere(null);
    };
  }, [picksFace]);
  const [seenThrough, setSeenThrough] = useState(0);
  useEffect(() => {
    stage.current?.watchSeeThrough((paths) => setSeenThrough(paths.length));
    return () => stage.current?.watchSeeThrough();
  }, []);
  useEffect(() => {
    stage.current?.watchFootprint(([x, y]) => setFootprint(`${Math.round(x * MM)}×${Math.round(y * MM)}`));
    return () => stage.current?.watchFootprint();
  }, []);
  useEffect(() => {
    stage.current?.watchSquare(onSquare);
    return () => stage.current?.watchSquare();
  }, [onSquare]);

  const { src: loadSrc, far: loadFar, triangles: loadTriangles, token: loadToken } = target;
  useEffect(() => {
    let live = true;
    const made = stage.current;
    const show = (detail: "far" | "full") => (model: { drawings: number }) => {
      if (live) setShown({ token: loadToken, state: "ready", detail, ...model });
      return true;
    };
    (async () => {
      if (!made) throw new Error("This browser can't draw 3D.");
      // A far copy that can't be opened is no reason to stop: the full model may still open.
      const first = loadFar !== undefined && (await made.load(loadFar).then(show("far"), () => false));
      // A newer model took this one's place meanwhile: its own load must not be pushed aside.
      if (!live) return;
      if (first && made.plain && loadTriangles > MOST_WITHOUT_CHIP) return;
      // And a full model that can't be opened leaves the far copy on the stage.
      await made.load(loadSrc, first).then(show("full"), (error) => {
        if (!first) throw error;
      });
    })().catch(() => live && setShown({ token: loadToken, state: "failed" }));
    return () => {
      live = false;
    };
  }, [loadSrc, loadFar, loadTriangles, loadToken]);

  useEffect(() => onState?.(state), [state, onState]);

  return <div ref={box} role="img" aria-label={label} data-state={state} data-drawings={state === "ready" ? shown.drawings : undefined} data-detail={state === "ready" ? shown.detail : undefined} data-turning={turns} data-up={up} data-front={front} data-footprint={footprint} data-selected={selected.join("\n") || undefined} data-marked={marked.length || undefined} data-pins={pins.length || undefined} data-hidden={hidden.length || undefined} data-see-through={seenThrough || undefined} data-face={faceHere === null ? undefined : faceHere ? "fits" : "unfit"} data-cut={cut ? "" : undefined} className={className} />;
}
