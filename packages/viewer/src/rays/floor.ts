import { abs, dot, float, fract, max, mix, smoothstep, step, texture, uv, vec2, vec3 } from "three/tsl";
import { type Color, type DataTexture, MeshPhysicalNodeMaterial, type Node } from "three/webgpu";
import { clouds, tile, value } from "./noise.ts";

// The floor of the hall as the realistic style draws it (`styles/surface.ts`), said again for the ray tracer:
// it reads no shader text, only graphs. It is worked out where a ray meets it, so it is as sharp up close as far away.

/** Noise in four layers, as the realistic style has it: two clouds, streaks and specks. */
const wear = () =>
  tile(1024, (x, y) => {
    const streaks = value(x * 6, y * 150, 6, 150, 40) * 0.6 + value(x * 12, y * 350, 12, 350, 41) * 0.4;
    const specks = value(x * 210, y * 210, 210, 210, 42) * value(x * 97, y * 97, 97, 97, 43);
    return [clouds(x, y, 4, 10), clouds(x, y, 5, 25), streaks, specks];
  });

/** Makes the hall's floors. A floor's `uv` is where it is, in metres. */
export function createFloors() {
  let from: DataTexture | undefined;
  const made = new Map<string, MeshPhysicalNodeMaterial>();

  function graph(ground: Color | undefined, line: Color | undefined) {
    const at = uv();
    const seen = (where: Node<"vec2">) => texture(from!, where);
    const [big, mid, small, fine, near] = [seen(at.div(23).add(0.31)), seen(at.yx.div(6.7)), seen(at.div(1.9)), seen(at.yx.div(0.43).add(0.17)), seen(at.div(0.13))];
    const tyre = smoothstep(0.6, 0.8, seen(vec2(at.x.div(47), at.y.div(3.1))).r).mul(smoothstep(0.35, 0.65, big.g));
    const scratch = smoothstep(0.86, 0.98, seen(vec2(dot(at, vec2(0.83, 0.56)).div(5), dot(at, vec2(-0.56, 0.83)).div(3))).b).mul(smoothstep(0.5, 0.7, small.r));
    let colour: Node<"vec3">;
    let rough: Node<"float">;
    if (ground) {
      const haze = smoothstep(0.35, 0.8, mid.g.mul(0.5).add(big.r.mul(0.3)).add(small.g.mul(0.2)));
      const laid = vec3(ground.r, ground.g, ground.b).mul(big.r.mul(0.12).add(0.94)).mul(float(1).sub(tyre.mul(0.2).mul(fine.r.mul(0.5).add(0.5))));
      colour = mix(laid, laid.mul(1.25).add(0.01), scratch.mul(0.4));
      rough = haze.mul(0.05).add(tyre.mul(0.04)).add(scratch.mul(0.05)).add(0.16);
    } else {
      const cloud = big.r.mul(0.34).add(mid.g.mul(0.3)).add(small.r.mul(0.24)).add(fine.g.mul(0.12));
      const spill = mid.r.mul(0.55).add(small.g.mul(0.33)).add(fine.r.mul(0.12));
      const stain = smoothstep(0.585, 0.61, spill);
      const bare = smoothstep(0.62, 0.68, big.g.mul(0.4).add(small.r.mul(0.4)).add(fine.r.mul(0.2)));
      let poured: Node<"vec3"> = mix(vec3(0.105, 0.106, 0.107), vec3(0.235, 0.234, 0.229), smoothstep(0.15, 0.9, cloud));
      poured = poured.mul(float(1).sub(stain.mul(0.16)));
      poured = mix(poured, vec3(0.27, 0.268, 0.262), bare.mul(0.35)).mul(fine.g.mul(0.2).add(0.9)).mul(near.g.mul(0.16).add(0.92));
      poured = poured.mul(float(1).sub(tyre.mul(0.3).mul(fine.r.mul(0.4).add(0.6)))).add(scratch.mul(0.035));
      poured = poured.mul(float(1).sub(smoothstep(0.42, 0.7, near.a).mul(0.35)));
      // Saw cuts every five metres, filled dark.
      const cut = abs(fract(at.div(5).add(0.5)).sub(0.5)).mul(5);
      const joint = max(step(cut.x, float(0.004)), step(cut.y, float(0.004)));
      colour = poured.mul(float(1).sub(joint.mul(0.7)));
      rough = mix(smoothstep(0.3, 0.72, mid.g.mul(0.5).add(small.g.mul(0.5))).mul(0.2).add(0.5), float(0.9), joint);
    }
    if (line) {
      // Paint on the floor, worn off by wheels.
      const gone = smoothstep(0.5, 0.66, small.g.mul(0.45).add(fine.r.mul(0.35)).add(near.g.mul(0.2))).mul(0.85);
      colour = mix(vec3(line.r, line.g, line.b).mul(fine.g.mul(0.25).add(0.68)), colour, gone);
      rough = mix(float(0.55), rough, gone);
    }
    const material = new MeshPhysicalNodeMaterial(ground ? { clearcoat: 0.6, clearcoatRoughness: 0.08 } : {});
    material.colorNode = colour;
    material.roughnessNode = rough;
    material.metalness = 0;
    return material;
  }

  return {
    /** Makes the picture that every floor needs, once. */
    async ready() {
      from ??= await wear();
    },
    /** The floor, or the lines of colour `line` on it: epoxy in `ground`, or bare concrete without it. */
    of(ground?: Color, line?: Color) {
      const key = `${ground?.getHexString()} ${line?.getHexString()}`;
      if (!made.has(key)) made.set(key, graph(ground, line));
      return made.get(key)!;
    },
    has: (material: unknown) => [...made.values()].some((one) => one === material),
    dispose() {
      for (const material of made.values()) material.dispose();
      made.clear();
      from?.dispose();
      from = undefined;
    },
  };
}
