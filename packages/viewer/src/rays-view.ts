import type { Color, Object3D, PerspectiveCamera, Vector3 } from "three";
import type { PhotoScene } from "./scenes.ts";

// A ray traced picture takes seconds, so it can't follow a camera that moves. The stage draws the realistic style
// all the time, and once the view rests this lays a ray traced picture over it, which gets finer for a while.
// The ray tracer itself is big and only for the Look page: whoever shows a stage hands over how to load it.

/** The light of the Look page, for a stage that stands with Z up. */
export type LitBy = { sun: { from: Vector3; colour: Color; strength: number; soft: number }; fill: { from: Vector3; strength: number }; reflections: number };

/** What stands around the machine: a factory hall, a studio with paper in a colour, or a photo of a room. */
export type Around = { kind: "hall"; hall: Object3D; middle: Vector3 } | { kind: "studio"; paper: Color } | { kind: "room" };

/** All that a ray traced picture shows. `floor` is the middle of the machine's floor, `middle` its own middle. */
export type RaysPicture = {
  things: readonly Object3D[];
  around: Around;
  room: PhotoScene | "studio";
  lit: LitBy;
  floor: Vector3;
  middle: Vector3;
  radius: number;
  camera: PerspectiveCamera;
  /** Where the lens is sharp, in metres from it. */
  focus: number;
  exposure: number;
  width: number;
  height: number;
};

/** Timing of one ray traced film picture, in milliseconds, and whether the scene's tree had to be built again. */
export type RaysTiming = { copy: number; build: number; trace: number; denoise: number; total: number; rebuilt: boolean };

/** How one film picture is traced. */
export type RaysFrameOptions = {
  /** Rays a pixel: 8 for Good, 24 for Best. */
  samples: number;
  /** Keep the same noise sequence across frames (true, default) or vary it per frame (false). */
  stableNoise?: boolean;
  /** Random strategy: Sobol (default), blue noise dither, or PCG. */
  random?: "sobol" | "blue" | "pcg";
  /** Yield through WebGPU completion and MessageChannel instead of requestAnimationFrame, so a hidden tab keeps going. */
  background?: boolean;
  /** Called synchronously right after the finished picture is drawn to the canvas, before the browser can clear it (Safari). */
  onDrawn?: (canvas: HTMLCanvasElement) => void;
};

export type Rays = {
  /**
   * Draws `picture`, and says `shown` each time a finer one stands on the canvas: `share` is how much of the work is
   * done. Ends when it is as fine as it gets, or once `stopped` says so. Fails when this computer can't do it.
   */
  draw(picture: RaysPicture, stopped: () => boolean, shown: (share: number) => void): Promise<void>;
  /**
   * Draws one picture for a film at `options.samples`, reusing the scene when only parts or the camera moved.
   * Returns its timing breakdown, or null if stopped.
   */
  frame(picture: RaysPicture, options: RaysFrameOptions, stopped: () => boolean): Promise<RaysTiming | null>;
  /** The picture that shows, as a PNG file, or null while none does. */
  save(): Promise<Blob | null>;
  dispose(): void;
};
/** What `@kinemate/viewer/rays` gives. */
export type RaysModule = { createRays(canvas: HTMLCanvasElement): Promise<Rays> };

/**
 * What the ray traced picture is doing: nothing, waiting for the view to rest, drawing one, or showing one: `seconds` is
 * how long it took so far, and `share` how much of its work is done, up to 1. `failed` when this computer couldn't.
 */
export type RaysState = { state: "off" | "waiting" | "failed" } | { state: "drawing"; share: number } | { state: "shown"; share: number; seconds: number };

/**
 * Whether this computer can ray trace: a browser with WebGPU, and a graphics chip of its own that gives a compute
 * program enough room. A picture made without one would take minutes.
 */
export async function canTrace(): Promise<boolean> {
  const adapter = await navigator.gpu?.requestAdapter({ powerPreference: "high-performance" }).catch(() => null);
  return Boolean(adapter && !adapter.info.isFallbackAdapter && adapter.limits.maxStorageBufferBindingSize >= LEAST_ROOM);
}

/** How long the view must rest before a picture starts. */
const REST_MS = 350;
/** The least room, in bytes, for one list a compute program reads: the shapes of a machine of a few million triangles. */
const LEAST_ROOM = 256 * 1024 * 1024;
/** The most pixels a picture has: a big screen's fifteen million would take minutes. */
const MOST_PIXELS = 3_200_000;

/** Lays ray traced pictures over the canvas of a stage in `container`. `picture` says what to draw now, or nothing while there is nothing to draw. */
export function createRaysView(container: HTMLElement, load: () => Promise<RaysModule>, picture: () => Omit<RaysPicture, "width" | "height"> | undefined, tell: (state: RaysState) => void) {
  const canvas = document.createElement("canvas");
  canvas.dataset.rays = "";
  Object.assign(canvas.style, { position: "absolute", inset: "0", width: "100%", height: "100%", pointerEvents: "none", opacity: "0" });
  let rays: Promise<Rays> | undefined;
  let live = true;
  /** Counts the pictures begun: one that isn't the last stops. */
  let turn = 0;
  let movedAt = performance.now();
  let begun = false;
  let drawing = false;
  let now: RaysState = { state: "waiting" };
  const say = (state: RaysState) => tell((now = state));
  tell(now);

  async function begin() {
    const wanted = picture();
    const { clientWidth, clientHeight } = container;
    if (!wanted || !clientWidth || !clientHeight) return;
    begun = drawing = true;
    const mine = ++turn;
    const started = performance.now();
    const stopped = () => !live || mine !== turn;
    say({ state: "drawing", share: 0 });
    try {
      const fine = Math.min(devicePixelRatio, 2, Math.sqrt(MOST_PIXELS / (clientWidth * clientHeight)));
      const tracer = await (rays ??= load().then((made) => made.createRays(canvas)));
      if (stopped()) return;
      await tracer.draw({ ...wanted, width: Math.round(clientWidth * fine), height: Math.round(clientHeight * fine) }, stopped, (share) => {
        canvas.style.transition = "opacity 260ms";
        canvas.style.opacity = "1";
        say({ state: "shown", share, seconds: (performance.now() - started) / 1000 });
      });
    } catch (error) {
      if (stopped()) return;
      console.error(error);
      begun = false;
      canvas.style.opacity = "0";
      say({ state: "failed" });
    } finally {
      drawing = false;
    }
  }

  return {
    canvas,
    /** Something in the picture changed: the live view shows until it rests again. */
    changed() {
      movedAt = performance.now();
      if (now.state === "failed") return;
      if (begun) turn++;
      begun = false;
      if (now.state === "waiting") return;
      canvas.style.transition = "none";
      canvas.style.opacity = "0";
      say({ state: "waiting" });
    },
    /** Called each frame while the view rests. A picture that was stopped is let go of first. */
    rest() {
      if (!begun && !drawing && now.state !== "failed" && performance.now() - movedAt >= REST_MS) void begin();
    },
    /** Whether the graphics chip belongs to the ray tracer now, so the live view need not get finer. */
    get busy() {
      return begun;
    },
    /** The picture that shows, as a PNG file, or null while none does. */
    save: async () => (now.state === "shown" ? ((await (await rays)?.save()) ?? null) : null),
    dispose() {
      live = false;
      turn++;
      canvas.remove();
      void rays?.then((made) => made.dispose(), () => undefined);
      tell({ state: "off" });
    },
  };
}
export type RaysView = ReturnType<typeof createRaysView>;
