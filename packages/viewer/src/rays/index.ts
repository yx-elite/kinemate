// @ts-expect-error The package has types for its WebGL door only, and that one brings a second ray tracer along.
import { PhysicalCamera } from "three-gpu-pathtracer/src/objects/PhysicalCamera.js";
import { OIDNDenoiser, RANDOM_BLUE_DITHER, RANDOM_PCG, RANDOM_SOBOL, WebGPUPathTracer } from "three-gpu-pathtracer/webgpu";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { Color, CubeCamera, CubeRenderTarget, HalfFloatType, type Object3D, type PerspectiveCamera, RectAreaLight, Scene, type Texture, type Vector3, WebGPURenderer } from "three/webgpu";
import type { Rays, RaysFrameOptions, RaysPicture, RaysTiming } from "../rays-view.ts";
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
  let dead = false;
  const device = (renderer.backend as unknown as { device: GPUDevice }).device;
  device.addEventListener("uncapturederror", ({ error }) => {
    if (!dead) lost ??= error.message;
  });
  void device.lost.then(({ reason, message }) => {
    if (reason !== "destroyed" && !dead) lost ??= message || "The graphics device was lost.";
  });
  const raysLostError = (message: string) => Object.assign(new Error(message), { code: "rays-lost" });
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
  /** Kept between consecutive `frame()` calls so moving parts update transforms instead of rebuilding the whole scene. */
  let kept: { scene: Scene; eye: PerspectiveCamera; aroundKey: string; tone: Tone; brightness: number; width: number; height: number } | undefined;
  let currentRandom: RaysFrameOptions["random"] = "sobol";

  const yieldTick = () =>
    new Promise<void>((done) => {
      const { port1, port2 } = new MessageChannel();
      port1.onmessage = () => done();
      port2.postMessage(null);
    });

  const aroundKeyOf = ({ around, room, lit, floor, middle, radius, exposure }: RaysPicture) =>
    [
      around.kind,
      around.kind === "studio" ? around.paper.getHex() : around.kind === "hall" ? around.middle.toArray().join() : "",
      room,
      lit.sun.from.toArray().join(),
      lit.sun.colour.getHex(),
      lit.sun.strength,
      lit.sun.soft,
      lit.fill.from.toArray().join(),
      lit.fill.strength,
      lit.reflections,
      floor.toArray().join(),
      middle.toArray().join(),
      radius,
      exposure,
    ].join("|");

  function syncEye(eye: PerspectiveCamera, camera: PerspectiveCamera, focus: number) {
    Object.assign(eye, { up: camera.up.clone(), fov: camera.fov, near: camera.near, far: camera.far, aspect: camera.aspect, zoom: camera.zoom, view: camera.view && { ...camera.view }, focusDistance: focus, fStop: F_STOP });
    camera.matrixWorld.decompose(eye.position, eye.quaternion, eye.scale);
    eye.updateProjectionMatrix();
    eye.updateMatrixWorld(true);
  }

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
  async function sceneOf(picture: RaysPicture, stopped: () => boolean, synced?: { meshes: Object3D[] }): Promise<{ scene: Scene; tone: Tone; brightness: number }> {
    const { things, around, room, lit, floor, middle, radius, exposure } = picture;
    const scene = new Scene();
    await copier.ready();
    const ground = { middle: floor, radius };
    const all: Object3D[] = around.kind === "hall" ? [...things, around.hall] : [...things];
    if (around.kind === "room") {
      scene.add(copier.concrete(studio.stand(ground)));
    }
    const copied = synced ? synced.meshes : await copier.copy(all, stopped);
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
      kept = undefined;
      renderer.setSize(width, height, false);
      const { scene, tone, brightness } = await sceneOf(picture, stopped);
      if (stopped()) return;
      scene.updateMatrixWorld(true);
      const eye = new PhysicalCamera() as PerspectiveCamera;
      // The stage frames the machine in the part its panels leave free: `aspect` is of that part, and `view` makes the whole picture of it.
      syncEye(eye, camera, focus);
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
    async frame(picture, { samples, stableNoise = true, random = "sobol", background = false, onDrawn }, stopped): Promise<RaysTiming | null> {
      if (dead) return null;
      if (lost) throw raysLostError(lost);
      const t0 = performance.now();
      const { things, around, camera, focus, width, height } = picture;
      again = undefined;
      if (!kept || kept.width !== width || kept.height !== height) renderer.setSize(width, height, false);
      await copier.ready();
      const all: Object3D[] = around.kind === "hall" ? [...things, around.hall] : [...things];
      const { meshes, rebuilt: copyRebuilt, materialsChanged } = await copier.sync(all, stopped);
      if (stopped()) return null;
      const tCopy = performance.now();

      const aroundKey = aroundKeyOf(picture);
      const needsScene = !kept || copyRebuilt || kept.aroundKey !== aroundKey;
      let tone: Tone;
      let brightness: number;
      if (needsScene || !kept) {
        const built = await sceneOf(picture, stopped, { meshes });
        if (stopped()) return null;
        built.scene.updateMatrixWorld(true);
        const eye = new PhysicalCamera() as PerspectiveCamera;
        syncEye(eye, camera, focus);
        await tracer.setScene(built.scene, eye);
        kept = { scene: built.scene, eye, aroundKey, tone: built.tone, brightness: built.brightness, width, height };
        tone = built.tone;
        brightness = built.brightness;
      } else {
        kept.width = width;
        kept.height = height;
        syncEye(kept.eye, camera, focus);
        tracer.updateCamera();
        if (materialsChanged) tracer.updateMaterials();
        tracer.updateTransforms();
        tone = kept.tone;
        brightness = kept.brightness;
      }
      if (random !== currentRandom) {
        currentRandom = random;
        tracer.setRandom(random === "blue" ? RANDOM_BLUE_DITHER : random === "pcg" ? RANDOM_PCG : RANDOM_SOBOL);
      }
      tracer.stableNoise = stableNoise;
      const tBuild = performance.now();

      let done = false;
      let denoiseStart: number | undefined;
      let lastProgressAt = performance.now();
      let lastKey = "";
      const markProgress = (key: string) => {
        if (key === lastKey) return;
        lastKey = key;
        lastProgressAt = performance.now();
      };
      const onTracerProgress = ({ stage, progress, samples: counts }: { stage: string; progress: number | null; samples?: { avg: number } }) =>
        markProgress(`${stage}:${counts?.avg ?? progress ?? ""}`);
      const onDenoiserProgress = ({ progress }: { progress: number }) => markProgress(`denoise:${progress}`);
      const finished = () => {
        done = true;
        lastProgressAt = performance.now();
      };
      tracer.addEventListener("complete", finished);
      tracer.addEventListener("progress", onTracerProgress);
      denoiser.addEventListener("progress", onDenoiserProgress);
      try {
        tracer.maxSamples = samples;
        while (!done) {
          tracer.renderSample();
          if (denoiseStart === undefined && denoiser.running) {
            denoiseStart = performance.now();
            lastProgressAt = denoiseStart;
          }
          if (denoiser.running) {
            await new Promise((next) => setTimeout(next, 16));
          } else if (background || document.hidden) {
            await device.queue.onSubmittedWorkDone();
            await yieldTick();
          } else {
            await new Promise((next) => requestAnimationFrame(next));
          }
          if (stopped() || dead) return null;
          if (lost) throw raysLostError(lost);
          if (performance.now() - lastProgressAt > LONGEST_MS) throw raysLostError("The graphics chip stopped responding.");
        }
        const tDone = performance.now();
        tracer.renderTo(grade.light);
        again = () => grade.draw(tone, brightness);
        again();
        // Copy synchronously in the same task as `again()` so browsers that empty WebGPU canvases (Safari) never lose the frame.
        onDrawn?.(canvas);
        return {
          copy: tCopy - t0,
          build: tBuild - tCopy,
          trace: (denoiseStart ?? tDone) - tBuild,
          denoise: denoiseStart !== undefined ? tDone - denoiseStart : 0,
          total: tDone - t0,
          rebuilt: needsScene,
        };
      } finally {
        tracer.removeEventListener("complete", finished);
        tracer.removeEventListener("progress", onTracerProgress);
        denoiser.removeEventListener("progress", onDenoiserProgress);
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
      dead = true;
      for (const room of rooms.values()) void room.then((made) => made.dispose(), () => undefined);
      tracer.dispose();
      copier.dispose();
      studio.dispose();
      grade.dispose();
      renderer.dispose();
    },
  };
}
