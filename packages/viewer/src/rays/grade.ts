import { bloom } from "three/addons/tsl/display/BloomNode.js";
import { dot, float, fract, mix, pow, renderOutput, screenCoordinate, screenUV, sin, texture, uniform, vec2, vec3, vec4 } from "three/tsl";
import { AgXToneMapping, Color, HalfFloatType, NeutralToneMapping, NoToneMapping, type Node, RenderPipeline, RenderTarget, SRGBColorSpace, type WebGPURenderer } from "three/webgpu";

/** Light spills round a lamp in a lens: how much of it, how far, and from how bright. */
const SPILL = { strength: 0.09, wide: 0.55, from: 2.2 };
/** What a photographer does last: a little more contrast round a middle grey, more colour, darker corners, and the grain of film. */
const FINISH = { contrast: 1.26, middle: 0.42, colour: 1.1, corners: 0.22, grain: 0.012 };

/**
 * How light turns into colours. `film` as a camera in a hall sees it. `true` keeps every colour as it was chosen,
 * for a machine in a studio, where the paper behind it must be the colour of the page.
 */
export type Tone = "film" | "true";

/**
 * The light that comes out as `colour` in the `true` tone: the way back through three.js's neutral tone mapping.
 * Bright light turns whiter there, so a strong colour, such as a full red, comes out a little darker to stay as strong.
 */
export function lightOf(colour: Color, exposure: number): Color {
  const { clone, light } = { clone: colour.clone(), light: [colour.r, colour.g, colour.b] };
  const peak = Math.max(...light);
  // The top is pressed together, from 0.76 up to 1.
  const [start, room] = [0.76, 0.24];
  if (peak > start) {
    const top = Math.min(peak, 0.985 - 0.135 * (1 - Math.min(...light) / peak));
    const before = (room * room) / (1 - top) - room + start;
    const white = 1 - 1 / (0.15 * (before - top) + 1);
    for (let at = 0; at < 3; at++) light[at] = (Math.max(0, light[at]! / peak - white) / (1 - white)) * before;
  }
  const least = Math.min(...light);
  const lifted = least >= 0.04 ? 0.04 : Math.sqrt(least / 6.25) - least;
  return clone.setRGB(...(light.map((one) => (one + lifted) / exposure) as [number, number, number]));
}

/** Turns traced light into a photo, in the picture itself, so a saved one looks the same. */
export function createGrade(renderer: WebGPURenderer) {
  const light = new RenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false });
  const seen = texture(light.texture);
  const spill = bloom(seen, SPILL.strength, SPILL.wide, SPILL.from);
  const exposure = uniform(1);
  const speck = fract(sin(dot(screenCoordinate.xy, vec2(12.9898, 78.233))).mul(43758.5453)).sub(0.5).mul(FINISH.grain);
  const pipelineOf = (colour: Node<"vec3">) => {
    const pipeline = new RenderPipeline(renderer, vec4(colour.add(speck), 1));
    pipeline.outputColorTransform = false;
    return pipeline;
  };
  const film = () => {
    const mapped = renderOutput(vec4(seen.rgb.add(spill.rgb).mul(exposure), 1), AgXToneMapping, SRGBColorSpace).rgb;
    const colour = mix(vec3(dot(mapped, vec3(0.2126, 0.7152, 0.0722))), mapped, FINISH.colour).sub(FINISH.middle).mul(FINISH.contrast).add(FINISH.middle);
    const out = screenUV.sub(0.5).mul(vec2(1.1, 1)).length();
    return pipelineOf(colour.mul(float(1).sub(pow(out.mul(1.35), float(3)).mul(FINISH.corners))) as Node<"vec3">);
  };
  const plain = () => pipelineOf(renderOutput(vec4(seen.rgb.mul(exposure), 1), NeutralToneMapping, SRGBColorSpace).rgb as Node<"vec3">);
  const made: Partial<Record<Tone, RenderPipeline>> = {};
  return {
    /** Where the traced light goes. */
    light,
    draw(tone: Tone, brightness: number) {
      exposure.value = brightness;
      renderer.toneMapping = NoToneMapping;
      renderer.setRenderTarget(null);
      (made[tone] ??= tone === "film" ? film() : plain()).render();
    },
    dispose() {
      light.dispose();
      spill.dispose();
      for (const pipeline of Object.values(made)) pipeline.dispose();
    },
  };
}
