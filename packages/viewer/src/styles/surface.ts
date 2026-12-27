import { Color, CustomBlending, type Material, Matrix4, MeshStandardMaterial, OneFactor, OneMinusSrcAlphaFactor, type ShadowMaterial, SrcColorFactor, type Texture, Vector2, Vector3, Vector4, type WebGLProgramParametersWithUniforms, ZeroFactor } from "three";

// The realistic style's own lines in three.js's shader for a solid. A material that wears them has a second
// shader, for while `kmReal` is 1: the shaded style keeps its own, and draws with it to the pixel. They give each part what a CAD file
// never has: uneven roughness, faces that are not perfectly flat, edges that are a little round, and
// shade in its gaps. In the factory the lamps light it in pools, and the floor mirrors what stands on it.

/** What the lines read, shared by every material of one stage: a pass sets it once. Two stages may show side by side, such as the page and the film in the Share window. */
const surfaceUniforms = () => ({
  kmReal: { value: 0 },
  /** 1 while the floor's mirror picture or the hall's room map is drawn: those have no guide to read. */
  kmMirror: { value: 0 },
  /** 1 in the factory hall, whose lamps hang in rows and whose floor is dusty. */
  kmHallOn: { value: 0 },
  /** Whether the floor mirrors what stands on it, besides the lamps. */
  kmMirrors: { value: 1 },
  /** 1 for a floor of epoxy, and its colour. Else it is bare concrete. */
  kmCoated: { value: 0 },
  kmPaint: { value: new Color() },
  /** From where to where the hall's own floor lies, in X and Y. */
  kmLaid: { value: new Vector4() },
  /** The number of the picture, of those that are added up: each has its own grain. */
  kmTurn: { value: 0 },
  /** How round an edge is, in metres. */
  kmRound: { value: 0.0025 },
  /** How wide a pixel is a metre away, in metres. */
  kmPixel: { value: 0.001 },
  kmGuide: { value: null as Texture | null },
  kmShade: { value: null as Texture | null },
  kmNoise: { value: null as Texture | null },
  /** What the floor mirrors: its picture, its depth, where a point lies in it, and its nearest and farthest. */
  kmMirrored: { value: null as Texture | null },
  kmMirroredDepth: { value: null as Texture | null },
  kmMirrorPlace: { value: new Matrix4() },
  kmMirrorSpan: { value: new Vector2(0.1, 100) },
  kmMirrorSize: { value: new Vector2(1, 1) },
  /** The round floor under the shadow: its edge, its middle, its radius and how solid it is. */
  kmDisc: { value: null as Texture | null },
  kmDiscAt: { value: new Vector4() },
  /** 1 where a background with no gaps lies under the shadow. */
  kmBacked: { value: 0 },
  /** The middle of the hall's floor, and how high its lamps hang over it. */
  kmHall: { value: new Vector3() },
  kmLamps: { value: 8 },
  /** How far apart the lamps hang. */
  kmPitch: { value: new Vector2(5, 5) },
  /** Half the hall's size, for where a reflected line of sight meets its walls. */
  kmWalls: { value: new Vector2(10, 10) },
  /** Where the picture of the hall's light was taken from. */
  kmMapAt: { value: new Vector3() },
});

const VERTEX_HEAD = /* glsl */ `
varying vec3 vKmOn;
varying vec3 vKmOnFacing;
varying vec3 vKmWorld;
`;

const VERTEX_BODY = /* glsl */ `
{
  mat4 kmPlaceAll = modelMatrix;
  #ifdef USE_INSTANCING
    kmPlaceAll = kmPlaceAll * instanceMatrix;
  #endif
  vec3 kmScale = vec3(length(kmPlaceAll[0].xyz), length(kmPlaceAll[1].xyz), length(kmPlaceAll[2].xyz));
  vKmOn = transformed * kmScale;
  vKmOnFacing = objectNormal / max(kmScale, vec3(1e-6));
  vKmWorld = (kmPlaceAll * vec4(transformed, 1.0)).xyz;
}
`;

const SHADE_HERE = /* glsl */ `
float kmShadeHere() {
  vec2 at = gl_FragCoord.xy * 0.5 - 0.5;
  ivec2 low = ivec2(floor(at));
  vec2 f = fract(at);
  float away = 1.0 / gl_FragCoord.w;
  float sum = 0.0;
  float weight = 0.0;
  for (int k = 0; k < 4; k++) {
    ivec2 o = ivec2(k & 1, k >> 1);
    vec2 s = texelFetch(kmShade, max(low + o, ivec2(0)), 0).rg;
    float w = (o.x == 1 ? f.x : 1.0 - f.x) * (o.y == 1 ? f.y : 1.0 - f.y) + 0.02;
    w *= 1.0 / (1e-4 + abs(s.g - away) / away);
    sum += s.r * w;
    weight += w;
  }
  return sum / weight;
}
`;

const FRAGMENT_HEAD = /* glsl */ `
uniform float kmReal;
uniform float kmMirror;
uniform float kmHallOn;
uniform float kmMirrors;
uniform float kmCoated;
uniform vec3 kmPaint;
uniform vec4 kmLaid;
uniform float kmTurn;
uniform float kmRound;
uniform float kmPixel;
uniform highp sampler2D kmGuide;
uniform highp sampler2D kmShade;
uniform sampler2D kmNoise;
uniform sampler2D kmMirrored;
uniform highp sampler2D kmMirroredDepth;
uniform mat4 kmMirrorPlace;
uniform vec2 kmMirrorSpan;
uniform vec2 kmMirrorSize;
uniform vec3 kmHall;
uniform float kmLamps;
uniform vec2 kmPitch;
uniform vec2 kmWalls;
uniform vec3 kmMapAt;
varying vec3 vKmOn;
varying vec3 vKmOnFacing;
varying vec3 vKmWorld;
vec3 kmWarp;
float kmCardHere;
float kmCoat;

vec3 kmUnpack(vec2 e) {
  vec3 v = vec3(e, 1.0 - abs(e.x) - abs(e.y));
  float t = max(-v.z, 0.0);
  v.x += v.x >= 0.0 ? -t : t;
  v.y += v.y >= 0.0 ? -t : t;
  return normalize(v);
}

// The shade at this pixel, from the four half-size pixels round it that are as far away as it is.
${SHADE_HERE}
// How much of the lamps' light reaches a place: pools under the lamps, dim over them.
float kmLight(vec3 p) {
  if (kmHallOn < 0.5) return 1.0;
  float high = clamp((p.z - kmHall.z) / kmLamps, 0.0, 2.0);
  vec2 wave = 0.5 + 0.5 * cos(6.2831853 * (p.xy - kmHall.xy) / kmPitch);
  float pool = mix(1.0, 0.55 + 0.9 * wave.x * wave.y + 0.12 * (wave.x + wave.y), mix(0.35, 0.8, min(high, 1.0)));
  // Behind the racks, close to a wall, less light arrives; high up on it the lamps' shades cut it off.
  vec2 left = kmWalls - abs(p.xy - kmHall.xy);
  float behind = smoothstep(-0.1, 1.7, min(left.x, left.y));
  return pool * mix(1.0, 0.2, smoothstep(0.92, 1.35, high)) * mix(mix(0.5, 0.36, min(high, 1.0)), 1.0, behind);
}
`;

// Each part's own unevenness, from where a point sits on it, so it goes along when the part moves.
const SURFACE = /* glsl */ `
kmWarp = vec3(0.0);
kmCardHere = 0.0;
kmCoat = 0.0;
if (kmReal > 0.5) {
#ifdef KM_FLOOR
  vec2 kmF = vKmWorld.xy - kmHall.xy;
  vec4 kmBig = texture2D(kmNoise, kmF / 23.0 + 0.31);
  vec4 kmMid = texture2D(kmNoise, kmF.yx / 6.7);
  vec4 kmSmall = texture2D(kmNoise, kmF / 1.9);
  vec4 kmFine = texture2D(kmNoise, kmF.yx / 0.43 + 0.17);
  float kmCloud = kmBig.r * 0.34 + kmMid.g * 0.3 + kmSmall.r * 0.24 + kmFine.g * 0.12;
  // Old spills with a hard rim, pale patches, tyre marks along the aisles, and fine scratches.
  float kmSpill = kmMid.r * 0.55 + kmSmall.g * 0.33 + kmFine.r * 0.12;
  float kmStain = smoothstep(0.585, 0.61, kmSpill);
  float kmRim = smoothstep(0.57, 0.587, kmSpill) * (1.0 - kmStain);
  float kmBare = smoothstep(0.62, 0.68, kmBig.g * 0.4 + kmSmall.r * 0.4 + kmFine.r * 0.2);
  float kmTyre = smoothstep(0.6, 0.8, texture2D(kmNoise, vec2(kmF.x / 47.0, kmF.y / 3.1)).r) * smoothstep(0.35, 0.65, kmBig.g);
  float kmScratch = smoothstep(0.86, 0.98, texture2D(kmNoise, vec2(dot(kmF, vec2(0.83, 0.56)) / 5.0, dot(kmF, vec2(-0.56, 0.83)) / 3.0)).b) * smoothstep(0.5, 0.7, kmSmall.r);
  // Outside the walls the floor is bare concrete, whatever lies in the hall.
  kmCoat = kmCoated * step(kmLaid.x, vKmWorld.x) * step(kmLaid.y, vKmWorld.y) * step(vKmWorld.x, kmLaid.z) * step(vKmWorld.y, kmLaid.w);
  vec3 kmGround;
  metalnessFactor = 0.0;
  if (kmCoat > 0.5) {
    // Epoxy: one even colour and one even shine, hazed only a trace where wheels run. More, and the lamps in it break into patches.
    float kmHaze = smoothstep(0.35, 0.8, kmMid.g * 0.5 + kmBig.r * 0.3 + kmSmall.g * 0.2);
    kmGround = kmPaint * (0.94 + 0.12 * kmBig.r);
    kmGround *= 1.0 - 0.2 * kmTyre * (0.5 + 0.5 * kmFine.r);
    kmGround = mix(kmGround, kmGround * 1.25 + 0.01, 0.4 * kmScratch);
    roughnessFactor = 0.17 + 0.02 * kmHaze + 0.02 * kmTyre + 0.03 * kmScratch;
    // It never dries perfectly level: mirrored lines wave a little.
    kmWarp = vec3((kmMid.rg - 0.5) * 0.003 + (kmSmall.rg - 0.5) * 0.001, 0.0);
  } else {
    // Concrete: pale, cloudy and dull. Only a trace of shine is left, seen flat along the floor.
    kmGround = mix(vec3(0.105, 0.106, 0.107), vec3(0.235, 0.234, 0.229), smoothstep(0.15, 0.9, kmCloud));
    kmGround *= 1.0 - 0.16 * kmStain - 0.1 * kmRim;
    kmGround = mix(kmGround, vec3(0.27, 0.268, 0.262), kmBare * 0.35);
    kmGround *= 0.9 + 0.2 * kmFine.g;
    kmGround *= 1.0 - 0.3 * kmTyre * (0.6 + 0.4 * kmFine.r);
    kmGround += 0.035 * kmScratch;
    // Pores, and specks of stone.
    kmGround *= 1.0 - 0.3 * smoothstep(0.42, 0.7, kmFine.a);
    roughnessFactor = 0.62 + 0.16 * smoothstep(0.3, 0.72, kmMid.g * 0.5 + kmSmall.g * 0.5) - 0.1 * kmStain;
    // Saw cuts every five metres, filled dark.
    vec2 kmCut = abs(fract(kmF / 5.0 + 0.5) - 0.5) * 5.0;
    vec2 kmWide = max(fwidth(kmF), vec2(1e-5));
    vec2 kmLine = 1.0 - smoothstep(vec2(0.004), vec2(0.004) + kmWide, kmCut);
    kmLine *= min(vec2(1.0), 0.008 / kmWide + 0.12);
    float kmJoint = max(kmLine.x, kmLine.y);
    kmGround *= 1.0 - 0.7 * kmJoint;
    roughnessFactor = mix(roughnessFactor, 0.9, kmJoint);
    kmWarp = vec3((kmSmall.rg - 0.5) * 0.02 + (kmFine.rg - 0.5) * 0.03, 0.0);
  }
  diffuseColor.rgb = kmGround;
#else
  vec3 kmSide = abs(vKmOnFacing);
  vec3 kmGx = dFdx(vKmOn);
  vec3 kmGy = dFdy(vKmOn);
  vec2 kmAt;
  vec2 kmDx;
  vec2 kmDy;
  if (kmSide.x > kmSide.y && kmSide.x > kmSide.z) { kmAt = vKmOn.yz; kmDx = kmGx.yz; kmDy = kmGy.yz; }
  else if (kmSide.y > kmSide.z) { kmAt = vKmOn.xz; kmDx = kmGx.xz; kmDy = kmGy.xz; }
  else { kmAt = vKmOn.xy; kmDx = kmGx.xy; kmDy = kmGy.xy; }
  vec4 kmBig = textureGrad(kmNoise, kmAt * 0.61, kmDx * 0.61, kmDy * 0.61);
  vec4 kmMid = textureGrad(kmNoise, kmAt * 3.7 + 0.37, kmDx * 3.7, kmDy * 3.7);
  float kmLow = 1.0 - smoothstep(0.0, 0.55, vKmWorld.z - kmHall.z);
  float kmDirt = kmHallOn * kmLow * smoothstep(0.35, 0.75, kmBig.r * 0.5 + kmMid.g * 0.5);
  vec3 kmHue = diffuseColor.rgb;
  bool kmCard = metalness < 0.4 && kmHue.g > 0.45 * kmHue.r && kmHue.g < 0.9 * kmHue.r && kmHue.b > 0.12 * kmHue.r && kmHue.b < 0.66 * kmHue.r;
  if (metalness > 0.55) {
    float kmBrush = textureGrad(kmNoise, kmAt * vec2(1.3, 1.9), kmDx * vec2(1.3, 1.9), kmDy * vec2(1.3, 1.9)).b;
    metalnessFactor = 1.0;
    roughnessFactor = clamp(roughnessFactor * (0.97 + 0.06 * kmMid.r) + (kmBrush - 0.5) * 0.035 + 0.01 * (kmBig.g - 0.5), 0.12, 0.85);
    diffuseColor.rgb = pow(diffuseColor.rgb, vec3(0.6)) * (1.0 + 0.025 * (kmBig.g * 0.3 + kmBrush * 0.7));
    kmWarp = vec3(kmMid.r - 0.5, kmMid.g - 0.5, kmBig.r - 0.5) * 0.002;
  } else if (kmCard) {
    kmCardHere = 1.0;
    metalnessFactor = 0.0;
    roughnessFactor = 0.9;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.33))), 0.12) * 1.06;
    diffuseColor.rgb *= 0.68 + 0.12 * kmMid.g + 0.1 * kmBig.r + 0.1 * textureGrad(kmNoise, kmAt.yx * 1.1, kmDx.yx * 1.1, kmDy.yx * 1.1).b;
    kmWarp = vec3(kmMid.r - 0.5, kmMid.g - 0.5, kmBig.r - 0.5) * 0.05;
  } else {
    // Powder coat and plastic: a clear skin over an even colour, dulled where hands and dust were.
    metalnessFactor *= 0.12;
    roughnessFactor = clamp(roughnessFactor * (0.52 + 0.26 * kmMid.r) + 0.12 * (kmBig.g - 0.42), 0.16, 0.9);
    diffuseColor.rgb *= 0.86 + 0.1 * kmBig.r;
    kmWarp = vec3(kmMid.r - 0.5, kmMid.g - 0.5, kmBig.r - 0.5) * 0.013;
  }
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.06, 0.057, 0.052), 0.4 * kmDirt);
  roughnessFactor = mix(roughnessFactor, 0.85, 0.5 * kmDirt);
  #ifdef KM_WORN
    // Paint on the floor, worn off by wheels.
    float kmWorn = smoothstep(0.5, 0.72, texture2D(kmNoise, vKmWorld.xy / 1.9).g * 0.55 + texture2D(kmNoise, vKmWorld.yx / 0.37).r * 0.45);
    diffuseColor.rgb = mix(diffuseColor.rgb * 0.72, vec3(0.06, 0.061, 0.062), kmWorn * 0.85);
  #endif
#endif
}
`;

const NORMAL = /* glsl */ `
if (kmReal > 0.5) {
  #ifndef KM_FLOOR
  if (kmMirror < 0.5) {
    // Edges a little round: near one, the normals of both faces mix, over as much as they are round, or a pixel.
    ivec2 kmXy = ivec2(gl_FragCoord.xy);
    vec4 kmMine = texelFetch(kmGuide, kmXy, 0);
    int kmWide = int(clamp(kmRound / (vViewPosition.z * kmPixel), 1.0, 4.0));
    vec3 kmSum = normal * 1.5;
    for (int k = 0; k < 4; k++) {
      vec4 there = texelFetch(kmGuide, kmXy + kmWide * ivec2(k < 2 ? 1 : -1, (k & 1) == 0 ? 1 : -1), 0);
      if (abs(there.z - kmMine.z) < 0.5 && there.w > 0.5) kmSum += kmUnpack(there.xy);
    }
    vec3 kmTurned = normalize(kmSum);
    // Hands and wheels rub an edge first: its paint is thinner there, and it shines.
    float kmEdge = smoothstep(0.01, 0.12, 1.0 - dot(kmTurned, normal)) * (kmCardHere > 0.5 ? 0.0 : 1.0);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.35 + 0.012, kmEdge * 0.7);
    roughnessFactor = mix(roughnessFactor, 0.28, kmEdge * 0.6);
    normal = kmTurned;
  }
  #endif
  normal = normalize(normal + (viewMatrix * vec4(kmWarp, 0.0)).xyz);
}
`;

const FLOOR_MIRROR = /* glsl */ `
#if defined(KM_FLOOR) && defined(USE_ENVMAP)
if (kmReal > 0.5 && kmMirror < 0.5) {
  // The room map was taken from one place: the line of sight is followed to the lamps' height or the wall first.
  vec3 kmSight = reflect(-geometryViewDir, geometryNormal);
  kmSight = normalize((vec4(kmSight, 0.0) * viewMatrix).xyz);
  kmSight.z = max(kmSight.z, 0.02);
  vec3 kmTo = (vec3(sign(kmSight.xy) * kmWalls + kmHall.xy, kmHall.z + kmLamps) - vKmWorld) / (abs(kmSight) + 1e-4) * sign(kmSight);
  float kmGo = max(min(min(abs(kmTo.x), abs(kmTo.y)), abs(kmTo.z)), 0.1);
  vec3 kmMet = vKmWorld + kmSight * kmGo - kmMapAt;
  vec3 kmSeen = textureLod(envMap, envMapRotation * normalize(kmMet), roughnessToMip(material.roughness)).rgb * envMapIntensity;
  // Seen from above, a bare lamp would burn a white hole into the epoxy.
  kmSeen /= 1.0 + 0.3 * kmCoat * dot(kmSeen, vec3(0.2126, 0.7152, 0.0722));
  vec4 kmOnto = kmMirrorPlace * vec4(vKmWorld, 1.0);
  vec2 kmUv = kmOnto.xy / kmOnto.w + kmWarp.xy * 0.4;
  // How far what it mirrors stands from the floor's point: far things blur, a foot on the floor stays sharp.
  float kmNear = kmMirrorSpan.x;
  float kmFar = kmMirrorSpan.y;
  float kmNoiseHere = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + kmTurn * 0.61803399);
  float kmGap = 0.0;
  float kmHits = 0.001;
  if (kmMirrors > 0.5) for (int k = 0; k < 6; k++) {
    float a = (float(k) + kmNoiseHere) * 2.39996;
    float d = texture2D(kmMirroredDepth, kmUv + vec2(cos(a) * 0.6, sin(a)) * 0.018 * sqrt((float(k) + 0.3) / 6.0)).r * 2.0 - 1.0;
    if (d > 0.9999) continue;
    kmGap += max(2.0 * kmNear * kmFar / (kmFar + kmNear - d * (kmFar - kmNear)) - kmOnto.w, 0.0);
    kmHits += 1.0;
  }
  kmGap /= kmHits;
  float kmSpread = material.roughness * material.roughness * 1.1 * clamp(kmGap / max(kmOnto.w, 0.1) * 2.2, 0.02, 0.9);
  float kmBlur = kmSpread * kmMirrorSize.y * 0.35;
  float kmLod = max(log2(max(kmBlur, 1.0)), 0.0);
  vec4 kmGot = vec4(0.0);
  if (kmMirrors > 0.5) for (int k = 0; k < 10; k++) {
    float r = sqrt((float(k) + 0.5) / 10.0);
    float a = (float(k) + kmNoiseHere) * 2.39996;
    vec2 o = vec2(cos(a), sin(a) * 1.9) * r * kmSpread * vec2(kmMirrorSize.y / kmMirrorSize.x, 1.0);
    kmGot += textureLod(kmMirrored, kmUv + o, kmLod);
  }
  kmGot /= 10.0;
  // The lamps over an epoxy floor stand in it nearly as bright as they are. Concrete has no coat.
  vec3 kmImage = mix(vec3(dot(kmGot.rgb, vec3(0.2126, 0.7152, 0.0722))), kmGot.rgb, 0.7);
  radiance = (kmSeen * (1.0 - clamp(kmGot.a, 0.0, 1.0)) * 1.9 + kmImage * 1.6) * mix(0.6, 1.0, kmCoat);
}
#endif
`;

const SHADE = /* glsl */ `
if (kmReal > 0.5) {
  float kmOpen = kmMirror > 0.5 ? 1.0 : kmShadeHere();
  float kmFacing = saturate(dot(geometryNormal, geometryViewDir));
  float kmShine = saturate(pow(kmFacing + kmOpen, exp2(-16.0 * material.roughness - 1.0)) - 1.0 + kmOpen);
  // Light that bounces in a gap takes the colour of its walls.
  vec3 kmTint = material.diffuseContribution;
  vec3 kmBounced = max(vec3(kmOpen), ((kmOpen * (2.0404 * kmTint - 0.3324) + (-4.7951 * kmTint + 0.6417)) * kmOpen + (2.7552 * kmTint + 0.6903)) * kmOpen);
  float kmHere = kmLight(vKmWorld);
  reflectedLight.indirectDiffuse *= kmBounced * kmHere;
  #if defined(USE_ENVMAP) && !defined(KM_FLOOR)
    // The clear skin of paint and plastic mirrors the lamps sharper than the colour under it does.
    if (metalness < 0.55 && kmCardHere < 0.5 && kmMirror < 0.5) {
      float kmSkin = 0.04 + 0.6 * pow(1.0 - kmFacing, 5.0);
      reflectedLight.indirectSpecular += getIBLRadiance(geometryViewDir, geometryNormal, 0.16 + 0.35 * max(roughnessFactor - 0.25, 0.0)) * kmSkin * 0.85;
    }
  #endif
  #ifdef KM_FLOOR
    reflectedLight.indirectSpecular *= mix(1.0, kmShine, 0.6);
  #else
    reflectedLight.indirectSpecular *= kmShine * mix(1.0, kmHere, 0.45);
  #endif
  reflectedLight.directDiffuse *= mix(1.0, kmOpen, 0.45);
  reflectedLight.directSpecular *= mix(1.0, kmOpen, 0.7);
}
`;

/** The lines each material wears, and its own way to name its shader. */
const worn = new WeakMap<Material, { lines: Material["onBeforeCompile"]; nameOf: Material["customProgramCacheKey"] }>();

/** Has `material` run `change` on its shader after its own lines, unless it does so already, with `uniforms` for them to read. `name` tells its shader from the others. */
function put(uniforms: ReturnType<typeof surfaceUniforms>, material: Material, name: string, change: (shader: WebGLProgramParametersWithUniforms) => void) {
  const before = worn.get(material);
  const own = material.onBeforeCompile;
  if (before?.lines === own) return;
  // A finish chosen since then has put its own lines in their place: they go under these ones.
  const nameOf = before?.nameOf ?? material.customProgramCacheKey;
  const ownName = nameOf.call({ onBeforeCompile: own } as Material);
  const real = () => uniforms.kmReal.value === 1;
  const lines: Material["onBeforeCompile"] = (shader, renderer) => {
    own.call(material, shader, renderer);
    // Both shaders of a material read one set of values.
    Object.assign(shader.uniforms, uniforms);
    // A copy that fades brings the lines of the material it copies.
    if (real() && !shader.fragmentShader.includes("kmReal")) change(shader);
  };
  material.onBeforeCompile = lines;
  material.customProgramCacheKey = () => (material.onBeforeCompile !== lines ? nameOf.call(material) : real() ? `${ownName}|realistic ${name}` : ownName);
  worn.set(material, { lines, nameOf });
  material.needsUpdate = true;
}

/** `text` with `lines` right after each of three.js's chunks. */
function after(text: string, chunks: Record<string, string>) {
  return Object.entries(chunks).reduce((made, [chunk, lines]) => made.replace(`#include <${chunk}>`, `#include <${chunk}>\n${lines}`), text);
}

/** How a solid takes the realistic style: `floor` mirrors, `worn` is paint on the floor. All others go by their colour and metal. */
type Worn = "floor" | "worn" | "solid";
const DEFINES: Record<Worn, string> = { floor: "#define KM_FLOOR\n", worn: "#define KM_WORN\n", solid: "" };

// The picture is light until its last pass turns it into colours, but the shaded style lays its shadow over
// colours. On a floor that is partly see-through, light and colours don't darken alike, so the shadow says by
// how much the light there has to go down for the colour to end up as dark: what is there is multiplied by it.
const SHADOW_HEAD = /* glsl */ `
uniform highp sampler2D kmShade;
uniform sampler2D kmDisc;
uniform vec4 kmDiscAt;
uniform float kmBacked;
varying vec2 vKmFloor;
${SHADE_HERE}`;
const SHADOW = /* glsl */ `
float kmDark = opacity * (1.0 - getShadowMask() * kmShadeHere());
vec2 kmOnDisc = (vKmFloor - kmDiscAt.xy) / kmDiscAt.z;
float kmThere = max(kmBacked, dot(kmOnDisc, kmOnDisc) < 1.0 ? kmDiscAt.w * texture2D(kmDisc, kmOnDisc * 0.5 + 0.5).g : 0.0);
// With nothing under it, it only darkens a solid's edge that it cuts, such as a foot let into the floor.
if (kmThere < 1e-3) kmThere = 1.0;
float kmAfter = kmThere + kmDark * (1.0 - kmThere);
gl_FragColor = vec4(vec3(kmAfter / kmThere * pow(kmThere * (1.0 - kmDark) / kmAfter, 2.2)), kmDark);
`;
/** How the shadow meets what is there while it says what is left of its light. */
export const SHADOW_MEETS = { blending: CustomBlending, blendSrc: ZeroFactor, blendDst: SrcColorFactor, blendSrcAlpha: OneFactor, blendDstAlpha: OneMinusSrcAlphaFactor, depthWrite: false } as const;

/** What the solids of one stage wear, and the values it reads. */
export function createSurface() {
  const uniforms = surfaceUniforms();
  return {
    uniforms,
    /** Has a solid's `material` wear the lines. What is see-through keeps its own look: the guide shows what is behind it. */
    wear(material: Material, how: Worn = "solid") {
      if (!(material instanceof MeshStandardMaterial) || material.transparent) return;
      put(uniforms, material, how, (shader) => {
        shader.vertexShader = after(shader.vertexShader, { common: VERTEX_HEAD, begin_vertex: VERTEX_BODY });
        shader.fragmentShader = after(shader.fragmentShader, {
          common: DEFINES[how] + FRAGMENT_HEAD,
          metalnessmap_fragment: SURFACE,
          normal_fragment_maps: NORMAL,
          lights_fragment_maps: FLOOR_MIRROR,
          aomap_fragment: SHADE,
        }).replace("#include <tonemapping_fragment>", "if (kmReal > 0.5) gl_FragColor.rgb = min(gl_FragColor.rgb, vec3(24.0));\n#include <tonemapping_fragment>");
      });
    },
    /** Has the floor that shows only shadows show the soft shade under what stands on it too. It is drawn with `SHADOW_MEETS` then. */
    wearShade(material: ShadowMaterial) {
      put(uniforms, material, "shade", (shader) => {
        shader.vertexShader = after(shader.vertexShader, { common: "varying vec2 vKmFloor;", begin_vertex: "vKmFloor = (modelMatrix * vec4(position, 1.0)).xy;" });
        shader.fragmentShader = after(shader.fragmentShader, { common: SHADOW_HEAD, fog_fragment: SHADOW });
      });
    },
  };
}
export type Surface = ReturnType<typeof createSurface>;
