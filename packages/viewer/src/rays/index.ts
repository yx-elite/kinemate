// @ts-expect-error The package has types for its WebGL door only, and that one brings a second ray tracer along.
import { PhysicalCamera } from "three-gpu-pathtracer/src/objects/PhysicalCamera.js";
import { OIDNDenoiser, WebGPUPathTracer } from "three-gpu-pathtracer/webgpu";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { Color, CubeCamera, CubeRenderTarget, HalfFloatType, type Object3D, type PerspectiveCamera, RectAreaLight, Scene, type Texture, type Vector3, WebGPURenderer } from "three/webgpu";
import type { Rays, RaysPicture } from "../rays-view.ts";
import { scenePhoto } from "../scenes.ts";
import { createCopier } from "./copy.ts";
import { createGrade, lightOf, type Tone } from "./grade.ts";
import { createStudio, studioLamps } from "./studio.ts";

/** How many rays a pixel gets by each picture that shows: the first comes soon, the last is the finest. */
const PASSES = [8, 32, 80];
/** How often light bounces on from one thing to the next. */
const BOUNCES = 5;
/** How open the lens is: enough to feel like a photo, with the whole machine still sharp. */
const F_STOP = 4;
/** A computer that shows nothing after this long can't do it: the graphics chip refused what it was given. */
const LONGEST_MS = 60_000;

/** The lamps of the hall hang where the realistic style has them (`styles/dusk.ts`). `power` is how bright they are. */
const HALL = { alongX: 5.2, alongY: 4.6, long: 2.6, wide: 0.4, high: 8, across: 4, along: 3, power: 170, sky: new Color(0.009, 0.0105, 0.0135) };
/** How much brighter the lens is than the Look page's Brightness says. */
const EXPOSURE = { hall: 0.42, studio: 0.9, room: 1 };
/** How far out of focus the photo of a room is, as on the stage. */
const BLUR = 0.12;

function hallLamps({ x, y, z }: Vector3): RectAreaLight[] {
  const made: RectAreaLight[] = [];
  for (let at = 0; at < HALL.across * HALL.along; at++) {
    const [column, row] = [at % HALL.across, Math.floor(at / HALL.across)];
    // No two lamps of a real hall are quite the same.
    const lamp = new RectAreaLight(at % 3 ? 0xfff6e8 : 0xeaf4ff, HALL.power * (at % 2 ? 1.4 : 0.6), HALL.long, HALL.wide);
    lamp.position.set(x + (column - (HALL.across - 1) / 2) * HALL.alongX, y + (row - (HALL.along - 1) / 2) * HALL.alongY, z + HALL.high);
    lamp.lookAt(lamp.position.x, lamp.position.y, z);
    made.push(lamp);
  }
  return made;
}

/** Draws the stage by following light, on a `canvas` of its own. Made once, for many pictures. */
export async function createRays(canvas: HTMLCanvasElement): Promise<Rays> {
  // Without requiredLimits WebGPU caps each storage buffer at 128 MB, too small for a big machine's shapes.
  const adapter = await navigator.gpu?.requestAdapter({ powerPreference: "high-performance" }).catch(() => null);
  const requiredLimits = adapter
    ? { maxStorageBufferBindingSize: adapter.limits.maxStorageBufferBindingSize, maxBufferSize: adapter.limits.maxBufferSize }
    : undefined;
  const renderer = new WebGPURenderer({ canvas, antialias: false, powerPreference: "high-performance", requiredLimits });
  renderer.setPixelRatio(1);
  await renderer.init();
  if (!("isWebGPUBackend" in renderer.backend)) throw new Error("Ray tracing needs WebGPU.");
  let lost: string | undefined;
  (renderer.backend as unknown as { device: GPUDevice }).device.addEventListener("uncapturederror", ({ error }) => (lost ??= error.message));
  const tracer = new WebGPUPathTracer(renderer);
  Object.assign(tracer, { commonAttributes: ["normal", "tangent", "uv"], maxBounces: BOUNCES, adaptiveFrameBudget: false, frameBudget: 2_000_000, renderDelay: 0, fadeDuration: 0, renderToCanvas: false });
  const { initUNetFromURL } = await import("oidn-webgpu");
  const denoiser = new OIDNDenoiser({ initUNetFromURL, auxWeightsUrl: "/rays/rt_hdr_alb_nrm.tza" });
  // Without its weights the tracer would wait for a denoised picture that never comes.
  denoiser.addEventListener("error", ({ error }) => (lost ??= error.message));
  tracer.setDenoiser(denoiser);
  const copier = createCopier();
  const studio = createStudio();
  const grade = createGrade(renderer);
  const rooms = new Map<RaysPicture["room"], Promise<Texture>>();
  /** Puts the picture that shows on the canvas once more. */
  let again: (() => void) | undefined;

  /** A room as light from all around. */
  function roomOf(name: RaysPicture["room"]) {
    if (!rooms.has(name))
      rooms.set(
        name,
        name === "studio"
          ? (async (): Promise<Texture> => {
              const room = new RoomEnvironment();
              const seen = new CubeRenderTarget(256, { type: HalfFloatType });
              new CubeCamera(0.1, 100, seen).update(renderer, room);
              room.dispose();
              return seen.texture;
            })()
          : scenePhoto(name),
      );
    return rooms.get(name)!;
  }

  /** The scene that `picture` shows, how its light turns into colours, and how bright the lens is. */
  async function sceneOf({ things, around, room, lit, floor, middle, radius, exposure }: RaysPicture, stopped: () => boolean): Promise<{ scene: Scene; tone: Tone; brightness: number }> {
    const scene = new Scene();
    await copier.ready();
    const ground = { middle: floor, radius };
    const all: Object3D[] = around.kind === "hall" ? [...things, around.hall] : [...things];
    if (around.kind === "room") {
      scene.add(copier.concrete(studio.stand(ground)));
    }
    const copied = await copier.copy(all, stopped);
    if (copied.length > 0) scene.add(...copied);
    if (around.kind === "hall") {
      scene.add(...hallLamps(around.middle));
      scene.background = HALL.sky;
      return { scene, tone: "film", brightness: exposure * EXPOSURE.hall };
    }
    const brightness = exposure * EXPOSURE[around.kind];
    scene.add(...studioLamps(lit, middle, radius));
    scene.environment = await roomOf(room);
    scene.environmentIntensity = lit.reflections;
    // Every room is made with Y up.
    scene.environmentRotation.x = scene.backgroundRotation.x = Math.PI / 2;
    if (around.kind === "room") {
      scene.background = scene.environment;
      scene.backgroundBlurriness = BLUR;
      return { scene, tone: "film", brightness };
    }
    const glow = lightOf(around.paper, brightness);
    scene.background = glow;
    scene.add(await studio.sheet(ground, glow, lit));
    return { scene, tone: "true", brightness };
  }

  return {
    async draw(picture, stopped, shown) {
      const { camera, focus, width, height } = picture;
      again = undefined;
      renderer.setSize(width, height, false);
      const { scene, tone, brightness } = await sceneOf(picture, stopped);
      if (stopped()) return;
      scene.updateMatrixWorld(true);
      const eye = new PhysicalCamera() as PerspectiveCamera;
      // The stage frames the machine in the part its panels leave free: `aspect` is of that part, and `view` makes the whole picture of it.
      Object.assign(eye, { up: camera.up.clone(), fov: camera.fov, near: camera.near, far: camera.far, aspect: camera.aspect, zoom: camera.zoom, view: camera.view && { ...camera.view }, focusDistance: focus, fStop: F_STOP });
      camera.matrixWorld.decompose(eye.position, eye.quaternion, eye.scale);
      eye.updateProjectionMatrix();
      eye.updateMatrixWorld(true);
      await tracer.setScene(scene, eye);
      let done = false;
      const finished = () => (done = true);
      tracer.addEventListener("complete", finished);
      try {
        const started = performance.now();
        for (const many of PASSES) {
          tracer.maxSamples = many;
          done = false;
          while (!done) {
            tracer.renderSample();
            await new Promise((next) => requestAnimationFrame(next));
            if (stopped()) return;
            if (lost) throw new Error(lost);
            if (many === PASSES[0] && performance.now() - started > LONGEST_MS) throw new Error("The first picture took too long.");
          }
          tracer.renderTo(grade.light);
          again = () => grade.draw(tone, brightness);
          again();
          shown(many / PASSES.at(-1)!);
        }
      } finally {
        tracer.removeEventListener("complete", finished);
        // Nothing goes on in the background of a picture that stopped.
        tracer.maxSamples = 1;
      }
    },
    save: () =>
      new Promise((resolve) => {
        if (!again) return resolve(null);
        // A browser may empty the canvas as soon as it is on the screen, as Safari does: draw and copy in one go.
        again();
        canvas.toBlob(resolve, "image/png");
      }),
    dispose() {
      for (const room of rooms.values()) void room.then((made) => made.dispose(), () => undefined);
      tracer.dispose();
      copier.dispose();
      studio.dispose();
      grade.dispose();
      renderer.dispose();
    },
  };
}
