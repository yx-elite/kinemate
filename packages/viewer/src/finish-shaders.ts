import { stageCut } from "@kinemate/design/tokens";
import type { Finish } from "@kinemate/schema";
import {
  type BufferAttribute,
  type BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  type InterleavedBufferAttribute,
  type MeshStandardMaterial,
  type Side,
  type Vector3,
  type WebGLProgramParametersWithUniforms,
} from "three";

// Most finishes are a plain solid, with only their colour, metal and roughness. Three are drawn in a
// way of their own, by a few lines added to three.js's own shader for a solid: see-through glass,
// checker plate with its raised diamonds, and a beam of light. A STEP file has no texture
// coordinates (the model files hold positions and normals only), so the diamonds are drawn from
// where a point sits on the part, the same size on every part.

/** How a finish is drawn. */
type Drawing = "solid" | "glass" | "plate" | "beam";

export const DRAWINGS: Record<Finish, Drawing> = {
  aluminium: "solid",
  steel: "solid",
  polished: "solid",
  paint: "solid",
  plastic: "solid",
  rubber: "solid",
  glass: "glass",
  "checker-plate": "plate",
  "light-beam": "beam",
};

/** Whether a part in `finish` casts a shadow. The sun shines through glass and light. */
export const castsShadow = (finish: Finish) => DRAWINGS[finish] === "solid" || DRAWINGS[finish] === "plate";

/**
 * Glass. `clear` is how much of what is behind a pane of clear glass it hides, looking straight
 * through it. A darker or deeper tint hides up to `tint` more, as smoked or coloured glass does. At
 * a slant glass reflects more and lets less through, up to `slant` more. What it covers takes only
 * `lit` of the light a solid would, so clear glass reads as clear, not milky. The plain picture has no
 * room to reflect, so its glass is see-through paint that hides `plain`.
 */
const GLASS = { clear: 0.05, tint: 0.35, slant: 0.7, lit: 0.45, plain: 0.3 };

/**
 * Checker plate: raised diamonds, each `long` metres long and `wide` wide, every other one turned
 * the other way, `pitch` metres apart along the diagonals. `high` is how far they stand up, more than
 * real plate so they read from a step away. Where a diamond gets smaller on screen than `fadeFrom`
 * of a pixel per metre of pitch, its relief fades out by `fadeTo`, so far plate never shimmers. The
 * diamonds' tops are worn smoother: their roughness drops by `worn`.
 */
const PLATE = { pitch: 0.032, long: 0.028, wide: 0.01, high: 0.0016, fadeFrom: 0.08, fadeTo: 0.3, worn: 0.35 };

/**
 * A light beam: it shows its own colour, never lit by the sun. Looking straight through it, it hides
 * `cover` of what is behind; at its edges, where you look along its side, it fades to nothing,
 * `edge` sets how fast. Its colour is `glow` times as bright as the colour itself, so its core turns
 * paler, as bright light does. Along its length it fades away from its source, `fall` sets how fast;
 * a beam as thick at both ends fades out over the last `ends` of its length at each end. The plain
 * picture draws it as see-through colour that hides `plain`.
 */
const BEAM = { cover: 0.45, edge: 1.6, glow: 1.6, fall: 1.4, ends: 0.3, plain: 0.4 };

const glsl = (value: number) => value.toFixed(5);

const VERTEX_HEAD = `
#ifdef KM_PLATE
varying vec3 vKmPlace;
varying vec3 vKmFacing;
#endif
#ifdef KM_BEAM
attribute vec2 kmBeam;
varying vec2 vKmBeam;
#endif
`;

// The part's own space, in metres: a model file may squeeze a mesh into a small box and scale it back.
const VERTEX_BODY = `
#ifdef KM_PLATE
  mat3 kmTurn = mat3(modelMatrix);
  #ifdef USE_INSTANCING
    kmTurn = kmTurn * mat3(instanceMatrix);
  #endif
  vec3 kmSize = vec3(length(kmTurn[0]), length(kmTurn[1]), length(kmTurn[2]));
  vKmPlace = transformed * kmSize;
  vKmFacing = objectNormal / kmSize;
#endif
#ifdef KM_BEAM
  vKmBeam = kmBeam;
#endif
`;

const FRAGMENT_HEAD = `
#ifdef KM_PLATE
varying vec3 vKmPlace;
varying vec3 vKmFacing;

// How high the plate stands at point p on a face, 0 to 1. Cells along the diagonals, a diamond in
// each, every other one turned a quarter. Each diamond is a rounded ridge with pointed ends.
float kmTread(vec2 p) {
  vec2 q = vec2(p.x + p.y, p.y - p.x) * (0.70710678 / ${glsl(PLATE.pitch)});
  vec2 cell = floor(q);
  vec2 at = (fract(q) - 0.5) * ${glsl(PLATE.pitch)};
  if (mod(cell.x + cell.y, 2.0) > 0.5) at = at.yx;
  vec2 share = at / vec2(${glsl(PLATE.long / 2)}, ${glsl(PLATE.wide / 2)});
  return max(0.0, 1.0 - pow(abs(share.x), 1.5) - share.y * share.y);
}

// The plate's height on one face, and how it changes from pixel to pixel across the screen.
vec3 kmFace(vec2 p) {
  float e = ${glsl(PLATE.pitch / 200)};
  float h = kmTread(p);
  vec2 slope = vec2(kmTread(p + vec2(e, 0.0)) - h, kmTread(p + vec2(0.0, e)) - h) * (${glsl(PLATE.high)} / e);
  return vec3(dot(slope, dFdx(p)), dot(slope, dFdy(p)), h);
}

// Bends the normal by the change in height across the screen (Mikkelsen, "Bump mapping
// unparametrized surfaces on the GPU"), in metres, so the slopes are as steep as they are.
vec3 kmBend(vec3 place, vec3 normal, vec2 dHdxy, float faceDirection) {
  vec3 sigmaX = dFdx(place);
  vec3 sigmaY = dFdy(place);
  vec3 r1 = cross(sigmaY, normal);
  vec3 r2 = cross(normal, sigmaX);
  float det = dot(sigmaX, r1) * faceDirection;
  vec3 grad = sign(det) * (dHdxy.x * r1 + dHdxy.y * r2);
  return normalize(abs(det) * normal - grad);
}
#endif
#ifdef KM_BEAM
varying vec2 vKmBeam;
#endif
`;

// Each face of the part takes the diamonds of the side it faces most: a box shows them on every side.
const PLATE_FRAGMENT = `
#ifdef KM_PLATE
{
  vec3 kmWeight = pow(abs(normalize(vKmFacing)), vec3(4.0));
  kmWeight /= kmWeight.x + kmWeight.y + kmWeight.z;
  vec3 kmTop = kmFace(vKmPlace.yz) * kmWeight.x + kmFace(vKmPlace.xz) * kmWeight.y + kmFace(vKmPlace.xy) * kmWeight.z;
  float kmPixel = max(length(fwidth(vKmPlace)), 1e-6) / ${glsl(PLATE.pitch)};
  float kmSeen = 1.0 - smoothstep(${glsl(PLATE.fadeFrom)}, ${glsl(PLATE.fadeTo)}, kmPixel);
  normal = kmBend(-vViewPosition, normal, kmTop.xy * kmSeen, faceDirection);
  roughnessFactor *= 1.0 - ${glsl(PLATE.worn)} * kmTop.z * kmSeen;
}
#endif
`;

/**
 * Set on a solid material, in the plain picture too: only a solid shows its inside where a cut opens
 * it. Glass and light stay see-through, as the plain picture draws them without their own lines.
 */
const SOLID = "KM_SOLID";

/** The colour the inside of a cut part shows in, in linear light: its back faces, seen through the cut. */
const CAP = `vec3(${new Color(stageCut.cap)
  .toArray()
  .map((part) => glsl(part))
  .join(", ")})`;

// A cut solid is drawn on both sides: where the cut opens it, its back faces show, filled in the
// cut's colour, flat and unlit, so it reads as sliced, not hollow.
// The material multiplies its colour by how much it covers after the stage's tone and screen colour
// (premultipliedAlpha), so what is written here is the colour where it covers.
// Glass: its tint covers part of what is behind it, its reflections add on top at full strength. A
// bright reflection covers what is behind it.
// A light beam: its colour, brightest where you look through most of it, never lit.
const OUTPUT = `
#if defined(KM_GLASS)
  float kmSlant = pow(1.0 - saturate(dot(geometryNormal, geometryViewDir)), 5.0);
  float kmBody = diffuseColor.a + (1.0 - diffuseColor.a) * (1.0 - dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722))) * ${glsl(GLASS.tint)};
  float kmCover = mix(kmBody, 1.0, kmSlant * ${glsl(GLASS.slant)});
  float kmShown = saturate(kmCover + dot(totalSpecular, vec3(0.2126, 0.7152, 0.0722)));
  gl_FragColor = vec4((totalDiffuse * (kmCover * ${glsl(GLASS.lit)}) + totalSpecular) / kmShown, kmShown);
#elif defined(KM_BEAM)
  float kmAlong = vKmBeam.y > 0.5 ? smoothstep(0.0, ${glsl(BEAM.ends)}, min(vKmBeam.x, 1.0 - vKmBeam.x)) : pow(1.0 - saturate(vKmBeam.x), ${glsl(BEAM.fall)});
  float kmLight = pow(abs(dot(geometryNormal, geometryViewDir)), ${glsl(BEAM.edge)}) * kmAlong;
  gl_FragColor = vec4(diffuseColor.rgb * ${glsl(BEAM.glow)}, kmLight * ${glsl(BEAM.cover)});
#else
  #include <opaque_fragment>
#endif
#if NUM_CLIPPING_PLANES > 0 && defined(${SOLID})
  if (!gl_FrontFacing) gl_FragColor = vec4(${CAP}, 1.0);
#endif
`;

/** Adds the lines for glass, checker plate and light beams to three.js's shader. Which of them run, the material's defines say. */
function finishShader(shader: WebGLProgramParametersWithUniforms) {
  shader.vertexShader = shader.vertexShader.replace("#include <common>", `#include <common>\n${VERTEX_HEAD}`).replace("#include <begin_vertex>", `#include <begin_vertex>\n${VERTEX_BODY}`);
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", `#include <common>\n${FRAGMENT_HEAD}`)
    .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>\n${PLATE_FRAGMENT}`)
    .replace("#include <opaque_fragment>", OUTPUT);
}

const DEFINES: Record<Drawing, string | undefined> = { solid: undefined, glass: "KM_GLASS", plate: "KM_PLATE", beam: "KM_BEAM" };

/**
 * Sets how `material` is drawn for `finish`: see-through or solid, and which lines of its shader run.
 * `side` is the side the CAD file drew it on, which a solid keeps. The plain picture draws glass and
 * light as see-through colour and checker plate as a solid: it draws on the processor, and each line
 * costs. A material whose way of drawing changed is built again; one that is drawn the same keeps
 * its shader.
 */
export function dress(material: MeshStandardMaterial, finish: Finish, side: Side, plain: boolean) {
  const drawing = DRAWINGS[finish];
  const define = plain ? undefined : DEFINES[drawing];
  const seeThrough = drawing === "glass" || drawing === "beam";
  const before = shaderKey(material);
  material.onBeforeCompile = finishShader;
  // The ray tracer has no use for the shader: it gives each finish a skin of its own (`rays/skins.ts`).
  material.userData.finish = finish;
  for (const name of [...Object.values(DEFINES), SOLID]) if (name) delete material.defines?.[name];
  if (define) material.defines = { ...material.defines, [define]: "" };
  if (!seeThrough) material.defines = { ...material.defines, [SOLID]: "" };
  material.transparent = seeThrough;
  material.depthWrite = !seeThrough;
  material.side = seeThrough ? DoubleSide : side;
  material.opacity = !seeThrough ? 1 : drawing === "glass" ? (plain ? GLASS.plain : GLASS.clear) : plain ? BEAM.plain : 1;
  material.premultipliedAlpha = seeThrough && !plain;
  // Light is as bright as its colour: the stage's tone would wash it out.
  material.toneMapped = !(drawing === "beam" && !plain);
  if (shaderKey(material) !== before) material.needsUpdate = true;
}

/** Whether a cut shows filled where it opens what wears `material`: a solid does, glass and light are hollow. */
export const fillsCut = (material: MeshStandardMaterial) => material.defines?.[SOLID] !== undefined;

/** What decides which shader a material needs, of what `dress` sets. */
const shaderKey = (material: MeshStandardMaterial) => `${Object.keys(material.defines ?? {}).join()}|${material.side}|${material.transparent}|${material.toneMapped}|${material.premultipliedAlpha}`;

/**
 * Where each point of a beam lies along it, for its fade: [along, even] for every vertex of
 * `positions`, in the part's own space scaled by `scale` to metres. A beam runs along its longest
 * side. Its source is its narrower end, as the tip of a cone of light: `along` is 0 there and 1 at
 * the far end. A beam about as thick at both ends, such as a cylinder or a box, has no one source:
 * `even` is 1, and it fades toward both ends.
 */
export function beamAlong(positions: BufferAttribute | InterleavedBufferAttribute, scale: Vector3): Float32Array {
  const count = positions.count;
  const at = (index: number, axis: number) => positions.getComponent(index, axis) * scale.getComponent(axis);
  const low = [Infinity, Infinity, Infinity];
  const high = [-Infinity, -Infinity, -Infinity];
  for (let index = 0; index < count; index++) {
    for (let axis = 0; axis < 3; axis++) {
      low[axis] = Math.min(low[axis], at(index, axis));
      high[axis] = Math.max(high[axis], at(index, axis));
    }
  }
  const sizes = [0, 1, 2].map((axis) => high[axis] - low[axis]);
  const long = sizes.indexOf(Math.max(...sizes));
  const across = [0, 1, 2].filter((axis) => axis !== long);
  const length = sizes[long] || 1;
  /** How wide the beam is near each end: the widest the points within a sixth of its length from it spread. */
  const ends = [0, 1].map(() => across.map(() => ({ low: Infinity, high: -Infinity })));
  const along = new Float32Array(count * 2);
  for (let index = 0; index < count; index++) {
    const share = (at(index, long) - low[long]) / length;
    along[index * 2] = share;
    const end = share < 1 / 6 ? ends[0] : share > 5 / 6 ? ends[1] : undefined;
    end?.forEach((spread, side) => {
      spread.low = Math.min(spread.low, at(index, across[side]));
      spread.high = Math.max(spread.high, at(index, across[side]));
    });
  }
  const [start, finish] = ends.map((end) => Math.max(0, ...end.map(({ low, high }) => high - low)));
  const even = Math.min(start, finish) > 0.8 * Math.max(start, finish);
  for (let index = 0; index < count; index++) {
    if (!even && finish < start) along[index * 2] = 1 - along[index * 2];
    along[index * 2 + 1] = even ? 1 : 0;
  }
  return along;
}

/** Gives `geometry` where each point lies along the beam, once: the shader of a light beam reads it. */
export function prepareBeam(geometry: BufferGeometry, scale: Vector3) {
  if (geometry.getAttribute("kmBeam")) return;
  geometry.setAttribute("kmBeam", new Float32BufferAttribute(beamAlong(geometry.getAttribute("position"), scale), 2));
}
