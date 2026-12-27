import { OIDNDenoiser, WebGPUPathTracer } from "three-gpu-pathtracer/webgpu";
import { AgXToneMapping, Color, type Object3D, PerspectiveCamera, RectAreaLight, Scene, type Vector3, WebGPURenderer } from "three/webgpu";
import { createCopier } from "./copy.ts";
import { floorMaterial } from "./floor.ts";

/** One lamp over the machine, by its middle. */
export type Lamp = { x: number; y: number; z: number; long: number; wide: number };
export type RaysParts = { middle: Vector3; paint?: Color; power?: number; sky?: number; things: readonly Object3D[]; lamps: readonly Lamp[]; camera: PerspectiveCamera; target: Vector3; exposure: number };

/** Try-out: one picture of the stage, ray traced. */
export async function trace({ things, lamps, camera, exposure, middle, paint, power = 95, sky = 1 }: RaysParts, canvas: HTMLCanvasElement, width: number, height: number, samples: number, say: (text: string) => void) {
  const from = performance.now();
  const since = () => `${((performance.now() - from) / 1000).toFixed(1)} s`;
  const renderer = new WebGPURenderer({ canvas, antialias: false });
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  renderer.toneMapping = AgXToneMapping;
  renderer.toneMappingExposure = exposure;
  await renderer.init();
  const scene = new Scene();
  const copier = createCopier();
  const solids = copier.copy(things, 1, { material: floorMaterial(renderer, paint), middle });
  scene.add(...solids);
  say(`${solids.length} solids copied ${since()}`);
  for (const [at, { x, y, z, long, wide }] of lamps.entries()) {
    const light = new RectAreaLight(at % 3 ? 0xfff6e8 : 0xeaf4ff, power * (at % 2 ? 1.4 : 0.6), long, wide);
    light.position.set(x, y, z);
    light.lookAt(x, y, 0);
    scene.add(light);
  }
  scene.background = new Color(0.06, 0.07, 0.09).multiplyScalar(sky);
  scene.updateMatrixWorld(true);
  const tracer = new WebGPUPathTracer(renderer);
  tracer.commonAttributes = ["normal"];
  tracer.maxBounces = 6;
  tracer.maxSamples = samples;
  tracer.adaptiveFrameBudget = false;
  tracer.frameBudget = 2_000_000;
  tracer.renderDelay = 0;
  tracer.fadeDuration = 0;
  const { initUNetFromURL } = await import("oidn-webgpu");
  tracer.setDenoiser(new OIDNDenoiser({ initUNetFromURL, auxWeightsUrl: "/rays/rt_hdr_alb_nrm.tza" }));
  const eye = new PerspectiveCamera().copy(camera, false);
  eye.aspect = width / height;
  eye.clearViewOffset();
  eye.updateProjectionMatrix();
  await tracer.setScene(scene, eye);
  say(`scene ready ${since()}`);
  await new Promise<void>((resolve) => {
    let done = false;
    tracer.addEventListener("complete", () => (done = true));
    let last = 0;
    const frame = () => {
      tracer.renderSample();
      if (performance.now() - last > 1000) say(`${tracer.compiling ? "compiling" : "drawing"} ${since()}`), (last = performance.now());
      if (done) return void requestAnimationFrame(() => (tracer.renderSample(), say(`done ${since()}`), resolve()));
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
  return { tracer, renderer, copier };
}
