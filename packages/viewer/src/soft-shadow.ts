import { ShaderChunk } from "three";

/**
 * How many places of the shadow map each pixel looks at. Every look blends four neighbours by itself, so
 * this many leave no steps you can see in a soft edge. On an Apple M4 they take as long as the five of
 * three.js. 16 take 5 % longer for a picture and look the same.
 */
const LOOKS = 12;
/** The angle a sunflower puts between one seed and the next, which spreads them evenly over a disc. */
const GOLDEN = Math.PI * (3 - Math.sqrt(5));

/** Where they are: spread evenly over a disc of radius 1, as X and Y. */
export const SHADOW_LOOKS: readonly (readonly [x: number, y: number])[] = Array.from({ length: LOOKS }, (_, at) => {
  const far = Math.sqrt((at + 0.5) / LOOKS);
  return [far * Math.cos(at * GOLDEN), far * Math.sin(at * GOLDEN)];
});

/** The lines of three.js that look at five places and turn those another way for each pixel. */
const OWN = /float phi = interleavedGradientNoise\( gl_FragCoord\.xy \) \* PI2;\s*shadow = \([^;]*\) \* 0\.2;/;

/**
 * Has every shadow fade from dark to light without dots. Out of the box three.js looks at five places only,
 * turned another way for each pixel, so a soft edge is a fine pattern of dots: on a plain screen, close up,
 * you see it on every light face. Here each pixel looks at the same places, more of them. They are written
 * out as numbers, so the graphics chip has nothing to work out for each pixel.
 *
 * Call it before the first picture. It changes the text all shaders are made from, so it holds for every view.
 */
export function softenShadows(): void {
  const looks = SHADOW_LOOKS.map(([x, y]) => `texture( shadowMap, vec3( shadowCoord.xy + vec2( ${x.toFixed(5)}, ${y.toFixed(5)} ) * radius, shadowCoord.z ) )`);
  ShaderChunk.shadowmap_pars_fragment = ShaderChunk.shadowmap_pars_fragment.replace(OWN, `shadow = ( ${looks.join(" + ")} ) * ${(1 / LOOKS).toFixed(6)};`);
}
