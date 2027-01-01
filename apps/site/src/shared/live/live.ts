// The live 3D view. There is one for the whole page: it goes to the picture that asks for it, stands in the same place with the same camera, and leaves when
// something else starts. It is the app's own view, and none of it loads before somebody asks.
import { type Light, litBy, type Materials, type PlayedMotion } from "@kinemate/schema";
import { createStage, type Stage } from "@kinemate/viewer/stage";
import { frame, h } from "../dom.ts";
import { blobOf } from "../files.ts";
import { lookNow, onLook } from "../look/theme.ts";
import { clamp } from "../math.ts";
import { wasSlow } from "../power.ts";
import { calm } from "../window.ts";
import "./live.css";

type Point = readonly [number, number, number];
/** A camera: what it looks at in metres, from which way round and how high in degrees (0 is along +X, -90 the front), and from how far. */
type Shot = { at: Point; round: number; high: number; far: number };
/** A machine as a picture has it. */
export type View = {
  /** The file of its 3D model. */
  model: string;
  motion: PlayedMotion;
  materials?: Materials;
  /** Parts that don't show. */
  hidden?: string[];
  /** How high its feet stand, in metres. */
  floor: number;
  /** Its light on the dark page, so black frames stand apart from the ground. */
  darkLight: Light;
  shot: Shot;
  /** Points that always stay in the picture: the camera steps back for them while somebody turns the machine. */
  keeps?: readonly Point[];
};
type Options = {
  /** Where its playhead starts, in seconds. */
  at: number;
  hear: (seconds: number, playing: boolean) => void;
  /** The view left, also because it was too slow here. */
  onClose: (slow: boolean) => void;
};
export type Live = NonNullable<Awaited<ReturnType<typeof openLive>>>;

const RAD = Math.PI / 180,
  /** How many degrees the app's camera sees from top to bottom, and how much of them may be filled. */
  SEES = 35,
  FILLS = 0.94,
  /** A box narrower than this sees less to the sides, so the camera stands back. */
  WIDE = 1.35;
/** How far back the camera stands so that all of `points` show. */
function farFor(points: readonly Point[], { at, round, high }: Shot, aspect: number) {
  const [a, up] = [round * RAD, high * RAD],
    tall = Math.tan((SEES / 2) * RAD) * FILLS;
  return Math.max(
    ...points.map(([x, y, z]) => {
      const [dx, dy, dz] = [x - at[0], y - at[1], z - at[2]],
        out = dx * Math.cos(a) + dy * Math.sin(a),
        side = Math.abs(dy * Math.cos(a) - dx * Math.sin(a)) / (tall * aspect),
        over = Math.abs(dz * Math.cos(up) - out * Math.sin(up)) / tall;
      return out * Math.cos(up) + dz * Math.sin(up) + Math.max(side, over);
    }),
  );
}
function poseOf({ at, round, high, far }: Shot, aspect: number) {
  const back = far * Math.max(1, WIDE / aspect) ** 0.85,
    [a, up] = [round * RAD, high * RAD];
  return {
    target: [...at] as [number, number, number],
    position: [at[0] + back * Math.cos(up) * Math.cos(a), at[1] + back * Math.cos(up) * Math.sin(a), at[2] + back * Math.sin(up)] as [number, number, number],
  };
}

type Kept = {
  stage: Stage;
  host: HTMLElement;
  /** The machine that stands on it. */
  view?: View;
  tell?: Options["hear"];
  /** Whether it already draws real materials. */
  styled: boolean;
};
let kept: Kept | undefined,
  closeNow: (() => void) | undefined,
  turn = 0;

function light({ stage, view }: Kept, dark: boolean) {
  stage.setDark(dark);
  stage.setLight(litBy(dark ? view?.darkLight : {}));
}
/** The stage in its box. When it can't be made, the box goes again, and so does its canvas: a browser has only a few 3D ones at a time. */
function stageIn(host: HTMLElement) {
  try {
    return createStage(host, lookNow() === "dark");
  } catch (error) {
    host.querySelector("canvas")?.getContext("webgl2")?.getExtension("WEBGL_lose_context")?.loseContext();
    host.remove();
    throw error;
  }
}
function build(): Kept {
  const host = h("div", { class: "live", "aria-hidden": "true" });
  document.body.append(host);
  const stage = stageIn(host),
    one: Kept = { stage, host, styled: false },
    canvas = host.querySelector("canvas")!;
  // The page scrolls, always: the view never hears the wheel or a finger.
  canvas.style.pointerEvents = "none";
  stage.setPlacement("z", "-y");
  // It stands on the page's own plain ground, with the app's grid.
  stage.setBackdrop({ scene: false, floor: null, factory: null });
  stage.setGrid(true);
  stage.watchPlayhead((seconds, playing) => one.tell?.(seconds, playing));
  stage.watchLevel(({ style }) => {
    one.styled = style === "realistic";
  });
  onLook(async (next) => () => light(one, next === "dark"));
  return one;
}
/** Puts the machine of `view` on the stage, as long as `mine` is the newest to ask. */
async function load(one: Kept, view: View, mine: number) {
  const { stage } = one;
  one.view = undefined;
  const file = await blobOf(view.model);
  if (mine !== turn) return;
  stage.setMotion(null);
  stage.setHidden([]);
  stage.setGround(view.floor);
  stage.setMaterials(view.materials ?? {});
  stage.setStyle("realistic");
  const url = URL.createObjectURL(file);
  await stage.load(url).finally(() => URL.revokeObjectURL(url));
  one.view = view;
}

/** Puts the live view in `box`, where the picture of `view` is. Null when something else asked meanwhile. Fails when 3D doesn't work here. */
export async function openLive(box: HTMLElement, view: View, { at, hear, onClose }: Options) {
  closeNow?.();
  const mine = ++turn,
    one = (kept ??= build()),
    { stage, host } = one;
  host.removeAttribute("data-on");
  box.append(host);
  try {
    if (one.view?.model !== view.model) await load(one, view, mine);
  } catch (error) {
    // Another machine that takes the place of this one ends its load too, and that is no fault.
    if (mine !== turn) return null;
    // Only the machine is missing. The stage stays for the next try, and hidden it draws nothing.
    host.style.visibility = "hidden";
    throw error;
  }
  if (mine !== turn) return null;
  light(one, lookNow() === "dark");
  stage.setHidden(view.hidden ?? []);
  stage.setMotion(view.motion, view.model);
  stage.setPlayhead(at);

  let turned = 0,
    lifted = 0,
    playing = false,
    open = true,
    seen = true,
    wants = false,
    low = 0;
  one.tell = (seconds, plays) => {
    playing = plays;
    hear(seconds, plays);
  };
  const stopFrames = stage.eachFrame(() => {
    const { clientWidth: width, clientHeight: height } = host;
    if (!width || !height) return;
    const { shot, keeps } = view,
      aspect = width / height,
      now = { ...shot, round: shot.round + turned, high: clamp(shot.high + lifted, 3, 70) };
    if (keeps) now.far *= Math.max(1, farFor(keeps, now, aspect) / farFor(keeps, shot, aspect));
    stage.steer(poseOf(now, aspect));
  });
  const play = () => {
    if (seen) stage.play(1, true);
    else wants = true;
  };
  // Out of sight it rests, and goes on when you are back.
  const watch = new IntersectionObserver(
    ([{ isIntersecting }]) => {
      if (isIntersecting === seen) return;
      seen = isIntersecting;
      host.style.visibility = seen ? "" : "hidden";
      if (seen) {
        if (wants) play();
      } else {
        wants = playing;
        stage.pause();
      }
    },
    { threshold: 0.02 },
  );
  watch.observe(box);
  function close(slow = false) {
    if (!open) return;
    open = false;
    closeNow = undefined;
    stopFrames();
    watch.disconnect();
    stage.watchCost();
    stage.pause();
    stage.setMarked([]);
    one.tell = undefined;
    host.removeAttribute("data-on");
    // Hidden it draws nothing.
    setTimeout(() => closeNow || (host.style.visibility = "hidden"), calm ? 0 : 320);
    onClose(slow);
  }
  closeNow = close;
  host.style.visibility = "";
  // A computer that turns out too slow gets the picture back.
  stage.watchCost(({ fps }) => {
    if (fps === null || !playing) return;
    low = fps < 11 ? low + 1 : 0;
    if (low < 8) return;
    wasSlow();
    close(true);
  });
  // It shows once it has drawn the machine with its materials: no half picture, no jump.
  for (let tries = 0; tries < 4 || (!one.styled && tries < 240); tries++) await frame();
  if (mine !== turn || !open) return null;
  host.setAttribute("data-on", "");
  return {
    play,
    pause() {
      wants = false;
      stage.pause();
    },
    seek: (seconds: number) => stage.setPlayhead(seconds),
    setMotion: (next: PlayedMotion) => stage.setMotion(next, view.model),
    /** Lights these parts. */
    mark: (paths: readonly string[]) => stage.setMarked(paths),
    /** How far somebody turned and lifted the camera, in degrees. */
    get turned() {
      return turned;
    },
    set turned(next) {
      turned = next;
    },
    get lifted() {
      return lifted;
    },
    set lifted(next) {
      lifted = next;
    },
    close: () => close(),
  };
}
