import { bloom } from "three/addons/tsl/display/BloomNode.js";
import { dot, float, fract, mix, pow, renderOutput, screenCoordinate, screenUV, sin, texture, uniform, vec2, vec3, vec4 } from "three/tsl";
import { AgXToneMapping, HalfFloatType, NoToneMapping, type Node, RenderPipeline, RenderTarget, SRGBColorSpace, type WebGPURenderer } from "three/webgpu";

/** Light spills round a lamp in a lens: how much of it, how far, and from how bright. */
const SPILL = { strength: 0.09, wide: 0.55, from: 2.2 };
/** What a photographer does last: a little more contrast and colour, darker corners, and the grain of film. */
const FINISH = { contrast: 1.26, colour: 1.1, corners: 0.22, middle: 0.42, grain: 0.012 };

/** Turns traced light into a photo, in the picture itself, so a saved one looks the same. */
export function createGrade(renderer: WebGPURenderer) {
  const light = new RenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false });
  const seen = texture(light.texture);
  const spill = bloom(seen, SPILL.strength, SPILL.wide, SPILL.from);
  const exposure = uniform(1);
  const bright = seen.rgb.add(spill.rgb).mul(exposure);
  let colour = renderOutput(vec4(bright, 1), AgXToneMapping, SRGBColorSpace).rgb as Node<"vec3">;
  const grey = dot(colour, vec3(0.2126, 0.7152, 0.0722));
  colour = mix(vec3(grey), colour, FINISH.colour);
  // Round a middle grey, so that dark places get darker and light ones lighter.
  colour = colour.sub(FINISH.middle).mul(FINISH.contrast).add(FINISH.middle);
  const out = screenUV.sub(0.5).mul(vec2(1.1, 1)).length();
  colour = colour.mul(float(1).sub(pow(out.mul(1.35), float(3)).mul(FINISH.corners)));
  const speck = fract(sin(dot(screenCoordinate.xy, vec2(12.9898, 78.233))).mul(43758.5453)).sub(0.5);
  colour = colour.add(speck.mul(FINISH.grain));
  const pipeline = new RenderPipeline(renderer, vec4(colour, 1));
  pipeline.outputColorTransform = false;
  return {
    /** Where the traced light goes. */
    light,
    draw(brightness: number) {
      exposure.value = brightness;
      renderer.toneMapping = NoToneMapping;
      renderer.setRenderTarget(null);
      pipeline.render();
    },
    dispose() {
      light.dispose();
      spill.dispose();
      pipeline.dispose();
    },
  };
}
