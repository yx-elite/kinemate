// @ts-expect-error The package has types for its WebGL door only, and that one brings a second ray tracer along.
import { PhysicalCamera } from "three-gpu-pathtracer/src/objects/PhysicalCamera.js";
import { OIDNDenoiser, WebGPUPathTracer } from "three-gpu-pathtracer/webgpu";
import { Color, type Object3D, type PerspectiveCamera, RectAreaLight, Scene, WebGPURenderer } from "three/webgpu";
import { createCopier } from "./copy.ts";
import { createGrade } from "./grade.ts";

/** One lamp over the machine, by its middle, in metres. */
export type Lamp = { x: number; y: number; z: number; long: number; wide: number };
/** What a picture is made of. The lens is sharp at `focus` metres. */
export type RaysParts = { things: readonly Object3D[]; lamps: readonly Lamp[]; camera: PerspectiveCamera; focus: number; exposure: number; width: number; height: number; samples: number };

const POWER = 170;
const SKY = new Color(0.009, 0.0105, 0.0135);
/** How open the lens is: enough to feel like a photo, with the whole machine still sharp. */
const F_STOP = 4;

/** Draws the stage by following light, on a `canvas` of its own. Made once, for many pictures. */
export async function createRays(canvas: HTMLCanvasElement) {
  const renderer = new WebGPURenderer({ canvas, antialias: false });
  renderer.setPixelRatio(1);
  await renderer.init();
  const tracer = new WebGPUPathTracer(renderer);
  tracer.commonAttributes = ["normal", "tangent", "uv"];
  tracer.maxBounces = 7;
  tracer.adaptiveFrameBudget = false;
  tracer.frameBudget = 2_000_000;
  tracer.renderDelay = 0;
  tracer.fadeDuration = 0;
  tracer.renderToCanvas = false;
  const { initUNetFromURL } = await import("oidn-webgpu");
  tracer.setDenoiser(new OIDNDenoiser({ initUNetFromURL, auxWeightsUrl: "/rays/rt_hdr_alb_nrm.tza" }));
  const copier = createCopier();
  const grade = createGrade(renderer);
  return {
    /** Draws one picture. Stops, and says false, once `stopped` says so. */
    async draw({ things, lamps, camera, focus, exposure, width, height, samples }: RaysParts, stopped: () => boolean, tell: (share: number) => void): Promise<boolean> {
      renderer.setSize(width, height, false);
      tracer.maxSamples = samples;
      const scene = new Scene();
      scene.add(...copier.copy(things));
      for (const [at, { x, y, z, long, wide }] of lamps.entries()) {
        const light = new RectAreaLight(at % 3 ? 0xfff6e8 : 0xeaf4ff, POWER * (at % 2 ? 1.4 : 0.6), long, wide);
        light.position.set(x, y, z);
        light.lookAt(x, y, 0);
        scene.add(light);
      }
      scene.background = SKY;
      scene.updateMatrixWorld(true);
      const eye = new PhysicalCamera() as PerspectiveCamera;
      Object.assign(eye, { up: camera.up.clone(), fov: camera.fov, near: camera.near, far: camera.far, aspect: width / height, zoom: camera.zoom, view: camera.view && { ...camera.view }, focusDistance: focus, fStop: F_STOP });
      camera.matrixWorld.decompose(eye.position, eye.quaternion, eye.scale);
      eye.updateProjectionMatrix();
      eye.updateMatrixWorld(true);
      let done = false;
      let share = 0;
      const finished = () => (done = true);
      const progress = (event: { stage: string; progress: number | null }) => (console.log("RAYS", event.stage, event.progress), share = event.stage === "rendering" ? (event.progress ?? 0) * 0.9 : event.stage === "denoising" ? 0.95 : share);
      await tracer.setScene(scene, eye);
      if (stopped()) return false;
      tracer.addEventListener("complete", finished);
      tracer.addEventListener("progress", progress as never);
      try {
        while (!done) {
          tracer.renderSample();
          tell(share);
          await new Promise((next) => requestAnimationFrame(next));
          if (stopped()) return false;
        }
        if ((window as { kmRaw?: number }).kmRaw === 1) { renderer.toneMappingExposure = exposure; renderer.toneMapping = 6; tracer.renderTo(null); return true; }
        tracer.renderTo(grade.light);
        grade.draw(exposure);
        return true;
      } finally {
        tracer.removeEventListener("complete", finished);
        tracer.removeEventListener("progress", progress as never);
      }
    },
    dispose() {
      tracer.dispose();
      copier.dispose();
      grade.dispose();
      renderer.dispose();
    },
  };
}
