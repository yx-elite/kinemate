import { abs, dot, float, fract, max, mix, smoothstep, step, texture, uv, vec2, vec3 } from "three/tsl";
import { type Color, DataTexture, LinearFilter, LinearMipmapLinearFilter, MeshBasicNodeMaterial, MeshPhysicalMaterial, type Node, QuadMesh, RenderTarget, RepeatWrapping, SRGBColorSpace, type WebGPURenderer } from "three/webgpu";

// The floor of the hall as the realistic style draws it (`styles/surface.ts`), said again for the ray tracer:
// it reads no shader text, only graphs. Its wear comes from the same kind of noise.

const SIZE = 512;

/** Noise in four layers, as the realistic style has it: two clouds, streaks and specks. It repeats without a seam. */
function noise(): DataTexture {
  const hash = (x: number, y: number, seed: number) => {
    let mixed = Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263) ^ Math.imul(seed + 1, 2147483647);
    mixed = Math.imul(mixed ^ (mixed >>> 13), 1274126177);
    return ((mixed ^ (mixed >>> 16)) >>> 0) / 4294967296;
  };
  const ease = (f: number) => f * f * f * (f * (f * 6 - 15) + 10);
  const value = (x: number, y: number, wide: number, high: number, seed: number) => {
    const [i, j] = [Math.floor(x), Math.floor(y)];
    const [u, v] = [ease(x - i), ease(y - j)];
    const at = (a: number, b: number) => hash(((a % wide) + wide) % wide, ((b % high) + high) % high, seed);
    return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
  };
  const clouds = (x: number, y: number, first: number, seed: number) => {
    let [sum, share, period] = [0, 0.5, first];
    for (let octave = 0; octave < 7; octave++, period *= 2, share *= 0.54) sum += share * value(x * period, y * period, period, period, seed + octave);
    return Math.min(1, Math.max(0, (sum - 0.52) * 1.9 + 0.5));
  };
  const data = new Uint8Array(SIZE * SIZE * 4);
  for (let row = 0; row < SIZE; row++)
    for (let column = 0; column < SIZE; column++) {
      const [x, y] = [column / SIZE, row / SIZE];
      const streaks = value(x * 6, y * 150, 6, 150, 40) * 0.6 + value(x * 12, y * 350, 12, 350, 41) * 0.4;
      const specks = value(x * 210, y * 210, 210, 210, 42) * value(x * 97, y * 97, 97, 97, 43);
      data.set([clouds(x, y, 4, 10), clouds(x, y, 5, 25), streaks, specks].map((one) => Math.round(one * 255)), (row * SIZE + column) * 4);
    }
  const made = new DataTexture(data, SIZE, SIZE);
  Object.assign(made, { wrapS: RepeatWrapping, wrapT: RepeatWrapping, magFilter: LinearFilter, minFilter: LinearMipmapLinearFilter, generateMipmaps: true, needsUpdate: true });
  return made;
}

/** How wide the painted floor is, in metres, and how many pixels it has along a side. */
export const SPAN = 44;
const PIXELS = 2048;

/** The hall's floor, painted once: epoxy in `paint`, or bare concrete without it. Its picture is `SPAN` metres wide. */
export function floorMaterial(renderer: WebGPURenderer, paint?: Color) {
  const from = noise();
  const at = uv().sub(0.5).mul(SPAN);
  const seen = (where: Node<"vec2">) => texture(from, where);
  const [big, mid, small, fine] = [seen(at.div(23).add(0.31)), seen(at.yx.div(6.7)), seen(at.div(1.9)), seen(at.yx.div(0.43).add(0.17))];
  const tyre = smoothstep(0.6, 0.8, seen(vec2(at.x.div(47), at.y.div(3.1))).r).mul(smoothstep(0.35, 0.65, big.g));
  const scratch = smoothstep(0.86, 0.98, seen(vec2(dot(at, vec2(0.83, 0.56)).div(5), dot(at, vec2(-0.56, 0.83)).div(3))).b).mul(smoothstep(0.5, 0.7, small.r));
  let colour: Node<"vec3">;
  let rough: Node<"float">;
  if (paint) {
    const haze = smoothstep(0.35, 0.8, mid.g.mul(0.5).add(big.r.mul(0.3)).add(small.g.mul(0.2)));
    const ground = vec3(paint.r, paint.g, paint.b).mul(big.r.mul(0.12).add(0.94)).mul(float(1).sub(tyre.mul(0.2).mul(fine.r.mul(0.5).add(0.5))));
    colour = mix(ground, ground.mul(1.25).add(0.01), scratch.mul(0.4));
    rough = haze.mul(0.05).add(tyre.mul(0.04)).add(scratch.mul(0.05)).add(0.16);
  } else {
    const cloud = big.r.mul(0.34).add(mid.g.mul(0.3)).add(small.r.mul(0.24)).add(fine.g.mul(0.12));
    const spill = mid.r.mul(0.55).add(small.g.mul(0.33)).add(fine.r.mul(0.12));
    const stain = smoothstep(0.585, 0.61, spill);
    const bare = smoothstep(0.62, 0.68, big.g.mul(0.4).add(small.r.mul(0.4)).add(fine.r.mul(0.2)));
    let ground: Node<"vec3"> = mix(vec3(0.105, 0.106, 0.107), vec3(0.235, 0.234, 0.229), smoothstep(0.15, 0.9, cloud));
    ground = ground.mul(float(1).sub(stain.mul(0.16)));
    ground = mix(ground, vec3(0.27, 0.268, 0.262), bare.mul(0.35)).mul(fine.g.mul(0.2).add(0.9));
    ground = ground.mul(float(1).sub(tyre.mul(0.3).mul(fine.r.mul(0.4).add(0.6)))).add(scratch.mul(0.035));
    ground = ground.mul(float(1).sub(smoothstep(0.42, 0.7, fine.a).mul(0.3)));
    // Saw cuts every five metres, filled dark.
    const cut = abs(fract(at.div(5).add(0.5)).sub(0.5)).mul(5);
    const joint = max(step(cut.x, float(0.004)), step(cut.y, float(0.004)));
    colour = ground.mul(float(1).sub(joint.mul(0.7)));
    rough = mix(smoothstep(0.3, 0.72, mid.g.mul(0.5).add(small.g.mul(0.5))).mul(0.2).add(0.5), float(0.9), joint);
  }
  const painted = (node: Node<"vec3">) => {
    const into = new RenderTarget(PIXELS, PIXELS, { depthBuffer: false, generateMipmaps: false, minFilter: LinearFilter });
    into.texture.colorSpace = SRGBColorSpace;
    const brush = new MeshBasicNodeMaterial();
    brush.colorNode = node;
    brush.toneMapped = false;
    const before = renderer.getRenderTarget();
    renderer.setRenderTarget(into);
    new QuadMesh(brush).render(renderer);
    renderer.setRenderTarget(before);
    brush.dispose();
    return into.texture;
  };
  const dull = painted(vec3(0, rough, 0));
  from.dispose();
  return new MeshPhysicalMaterial({ map: painted(colour), roughnessMap: dull, roughness: 1, ...(paint ? { clearcoat: 0.6, clearcoatRoughness: 0.08 } : {}) });
}
