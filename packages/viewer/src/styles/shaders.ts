// The passes of the outline and the realistic style, as GLSL. Every pass but the guide covers the whole picture.

/** What every pass that reads the guide needs: normals packed in two numbers, and points from depth. */
const GUIDE = /* glsl */ `
uniform highp sampler2D tDepth;
uniform highp sampler2D tGuide;
uniform mat4 uToView;
vec3 unpackNormal2(vec2 e) {
  vec3 v = vec3(e, 1.0 - abs(e.x) - abs(e.y));
  float t = max(-v.z, 0.0);
  v.x += v.x >= 0.0 ? -t : t;
  v.y += v.y >= 0.0 ? -t : t;
  return normalize(v);
}
vec3 viewAt(vec2 uv, float depth) {
  vec4 p = uToView * vec4(vec3(uv, depth) * 2.0 - 1.0, 1.0);
  return p.xyz / p.w;
}
`;

const PACKED = /* glsl */ `
// Pictures are added up as an eye sees them, not by their light: else a bright floor wins over a thin dark wire, and one lamp over all.
vec4 packed(vec4 c) {
  vec3 light = max(c.rgb, 0.0) / max(c.a, 1e-4);
  return vec4(sqrt(light / (1.0 + max(light.r, max(light.g, light.b)))) * c.a, c.a);
}
vec4 unpacked(vec4 c) {
  vec3 seen = c.rgb / max(c.a, 1e-4);
  seen *= seen;
  return vec4(seen / max(1.0 - max(seen.r, max(seen.g, seen.b)), 1e-3) * c.a, c.a);
}
`;

/** Each part and copy stands somewhere else, or has another size: that is its number. */
const NUMBER = /* glsl */ `
float numberOf() {
  mat4 place = modelMatrix;
  #ifdef USE_INSTANCING
    place = place * instanceMatrix;
  #endif
  float mixed = dot(place[3].xyz, vec3(12.9898, 78.233, 37.719)) + dot(vec3(place[0][0], place[1][1], place[2][2]), vec3(93.989, 17.137, 51.423));
  return 1.0 + floor(fract(sin(mixed) * 43758.5453) * 1990.0);
}
`;

/** The whole picture, as one triangle. */
export const SCREEN_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

export const GUIDE_VERTEX = /* glsl */ `
#include <common>
#include <clipping_planes_pars_vertex>
varying vec3 vNormalV;
varying vec2 vUvA;
flat varying float vNumber;
#ifdef KM_SEEN
  // How much of this copy is seen: of its body, and of its lines.
  attribute vec2 seen;
#endif
${NUMBER}
void main() {
  #include <beginnormal_vertex>
  #include <defaultnormal_vertex>
  #include <begin_vertex>
  #include <project_vertex>
  #if NUM_CLIPPING_PLANES > 0
    vClipPosition = -mvPosition.xyz;
  #endif
  vNormalV = transformedNormal;
  vUvA = uv;
  vNumber = numberOf();
  #ifdef KM_SEEN
    if (seen.x <= 0.0) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
  #endif
}
`;

/** Normal in two numbers, the part's number, and what it belongs to: 1 the machine, 2 the hall, 3 the floor. */
export const GUIDE_FRAGMENT = /* glsl */ `
#include <common>
#include <clipping_planes_pars_fragment>
uniform float uKind;
#ifdef KM_HOLES
uniform sampler2D uHoles;
#endif
varying vec3 vNormalV;
varying vec2 vUvA;
flat varying float vNumber;
void main() {
  #include <clipping_planes_fragment>
  #ifdef KM_HOLES
    if (texture2D(uHoles, vUvA).g < 0.5) discard;
  #endif
  vec3 n = normalize(vNormalV) * (gl_FrontFacing ? 1.0 : -1.0);
  n /= abs(n.x) + abs(n.y) + abs(n.z);
  vec2 e = n.z >= 0.0 ? n.xy : (1.0 - abs(n.yx)) * vec2(n.x >= 0.0 ? 1.0 : -1.0, n.y >= 0.0 ? 1.0 : -1.0);
  gl_FragColor = vec4(e, vNumber, uKind);
}
`;

/** An edge as a strip turned to the camera, a pixel or two wide however far away it is. One that is no line now has no size. */
export const LINES_VERTEX = /* glsl */ `
#include <common>
#if NUM_CLIPPING_PLANES > 0
  varying vec4 vCut;
#endif
attribute vec4 kmEnd;
attribute float kmCorner;
attribute vec4 kmLookA;
attribute vec4 kmLookB;
uniform float uFull;
uniform mat4 uStraight;
uniform vec2 uSize;
uniform float uWide;
uniform float uWider;
#ifdef KM_SEEN
  attribute vec2 seen;
#endif
uniform float uSpan;
varying vec2 vOff;
varying vec3 vMid;
flat varying float vLong;
flat varying float vHard;
flat varying float vRound;
flat varying float vNumber;
${NUMBER}
void main() {
  float wide = uWide * uWider;
  mat4 toView = modelViewMatrix;
  #ifdef USE_INSTANCING
    toView = toView * instanceMatrix;
  #endif
  vec3 a = (toView * vec4(position.xyz * uFull, 1.0)).xyz;
  vec3 b = (toView * vec4(kmEnd.xyz * uFull, 1.0)).xyz;
  float up = determinant(mat3(toView)) < 0.0 ? -1.0 : 1.0;
  float one = dot(mat3(toView) * kmLookA.xyz, -a) * up;
  float two = dot(mat3(toView) * kmLookB.xyz, -a) * up;
  vOff = vec2(0.0);
  vMid = vec3(0.0);
  vLong = 0.0;
  bool contour = one * two <= 0.0 || kmLookB.w > 0.5;
  // An outline is always whole. Its width says so too.
  vHard = contour ? 1.0 : kmLookA.w;
  vRound = 1.0 - kmLookA.w;
  vNumber = numberOf();
  #if NUM_CLIPPING_PLANES > 0
    vCut = vec4(0.0);
    bool back = false;
  #else
    bool back = kmLookB.w < 0.5 && one < 0.0 && two < 0.0;
  #endif
  // A thing that is taken away is shrunk to a point: it would leave a dot for each of its edges.
  bool gone = distance(a, b) < 1e-6;
  #ifdef KM_SEEN
    vHard *= seen.y;
    gone = gone || seen.y <= 0.0;
  #endif
  if (gone || back || (kmLookA.w < 0.01 && !contour) || (a.z > -uSpan && b.z > -uSpan)) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  if (a.z > -uSpan) a = mix(b, a, (-uSpan - b.z) / (a.z - b.z));
  if (b.z > -uSpan) b = mix(a, b, (-uSpan - a.z) / (b.z - a.z));
  vec4 ca = uStraight * vec4(a, 1.0);
  vec4 cb = uStraight * vec4(b, 1.0);
  vec3 na = ca.xyz / ca.w;
  vec3 nb = cb.xyz / cb.w;
  vec2 way = (nb.xy - na.xy) * 0.5 * uSize;
  vLong = length(way);
  way = vLong > 1e-3 ? way / vLong : vec2(1.0, 0.0);
  float reach = wide * 0.5 + 0.85;
  bool last = kmCorner > 0.5;
  #if NUM_CLIPPING_PLANES > 0
    // The strip lies flat on the screen, where places along a line that runs away from the camera are not evenly far apart: each is divided by how far away it is.
    vCut = vec4(last ? -b : -a, 1.0) / (last ? -b.z : -a.z);
  #endif
  float side = kmEnd.w;
  // An outline lies on its thing, not half beside it: the two of a thin wire become one.
  vec3 out3 = mat3(toView) * (kmLookA.xyz + kmLookB.xyz) * up;
  float turned = dot(vec2(-way.y, way.x), out3.xy);
  float inside = contour && kmLookB.w < 0.5 ? -sign(turned) * (wide * 0.5 - 0.3) : 0.0;
  vOff = vec2(last ? vLong + reach : -reach, side * reach);
  vMid = (last ? nb : na);
  vec2 at = vMid.xy + (way * (last ? reach : -reach) + vec2(-way.y, way.x) * (side * reach + inside)) * 2.0 / uSize;
  // A little before its own place: only what is clearly hidden is skipped here, the rest is looked at pixel by pixel.
  vec4 before = uStraight * vec4((last ? b : a) * 0.99, 1.0);
  gl_Position = vec4(at, max(before.z / before.w, -1.0), 1.0);
}
`;

/** How far away the guide is, for the graphics chip itself: it then skips a line far behind a solid before any work goes into it. */
export const DEPTHS = /* glsl */ `
uniform highp sampler2D tDepth;
varying vec2 vUv;
void main() {
  gl_FragColor = vec4(0.0);
  gl_FragDepth = texture2D(tDepth, vUv).r;
}
`;

/** One line: how strong it is here, and nothing where a solid stands before it. */
export const LINES_FRAGMENT = /* glsl */ `
${GUIDE}
#include <common>
#include <clipping_planes_pars_fragment>
#if NUM_CLIPPING_PLANES > 0
  varying vec4 vCut;
#endif
uniform mat4 uFromStraight;
uniform vec2 uGuide;
uniform vec2 uSize;
uniform float uWide;
uniform float uWider;
uniform float uStrength;
uniform float uThere;
// Which colour it goes into, and how much of it shows through what stands before it.
uniform vec3 uInto;
uniform float uThrough;
uniform float uNear;
uniform float uFar;
uniform float uFlat;
varying vec2 vOff;
varying vec3 vMid;
flat varying float vLong;
flat varying float vHard;
flat varying float vRound;
flat varying float vNumber;
void main() {
  #if NUM_CLIPPING_PLANES > 0
    vec3 vClipPosition = vCut.xyz / vCut.w;
  #endif
  #include <clipping_planes_fragment>
  float broad = uWide * uWider;
  float past = max(max(-vOff.x, vOff.x - vLong), 0.0);
  // It fades over more than a pixel on each side: a slanted line shows no stairs, on a plain screen either.
  float cover = 1.0 - smoothstep(broad * 0.5 - 0.85, broad * 0.5 + 0.85, length(vec2(past, vOff.y)));
  if (cover <= 0.0) discard;
  vec4 from = uFromStraight * vec4(vMid, 1.0);
  vec3 at = from.xyz / from.w;
  // The outline of something round lies a little behind the faces beside it. A hard edge lies on them: else the frame shows through a thin door.
  float slack = 0.0002 - at.z * mix(0.00004, 0.00025, max(vRound, uFlat));
  // It shows when it lies on, or before, the solid at its middle, or its own thing a pixel beside that: never what a gap beside it lets through.
  float seen = 0.0;
  ivec2 mid = ivec2(floor((vMid.xy * 0.5 + 0.5) * uGuide));
  vec2 way = normalize(vec2(dFdx(vOff.y), dFdy(vOff.y)));
  #ifdef KM_SOFT
    // Its soft edge does for the pixels beside it. To look there too would leave dots of a line that lies just behind a rim.
    const int looks = 1;
  #else
    const int looks = 3;
  #endif
  for (int k = 0; k < looks; k++) {
    ivec2 o = k == 0 ? ivec2(0) : ivec2(round(way * (k == 1 ? 1.2 : -1.2)));
    ivec2 xy = clamp(mid + o, ivec2(0), ivec2(uGuide) - 1);
    vec4 there = texelFetch(tGuide, xy, 0);
    if (k > 0 && uFlat < 0.5 && abs(there.z - vNumber) > 0.5) continue;
    if (there.w < 0.5) { seen = 1.0; break; }
    vec3 q = viewAt((vec2(xy) + 0.5) / uGuide, texelFetch(tDepth, xy, 0).r);
    #ifdef KM_SOFT
      // A line a hair behind a face is fainter there: else its pixels can't agree whether they are seen.
      seen = max(seen, smoothstep(-3.0, -0.8, max(at.z - q.z, dot(at - q, unpackNormal2(there.xy))) / slack));
      if (seen >= 1.0) break;
    #else
      if (at.z > q.z - slack || dot(at - q, unpackNormal2(there.xy)) > -slack) { seen = 1.0; break; }
    #endif
  }
  float shows = mix(uThrough, 1.0, seen);
  if (shows <= 0.0) discard;
  float thin = 1.0;
  #ifndef KM_BARE
  // On a thing only a few pixels wide, such as a wire, its two outlines run into one: that one is fainter.
  // Looked for aslant, so that it is found where two wires cross too, and only what lies behind counts as free.
  float wide = max(broad * 2.0 * uGuide.x / uSize.x, 2.4);
  vec2 along = vec2(way.y, -way.x);
  // Not at the very end of it: both its sides are free at any corner that stands out.
  float clear = min(wide * 3.0 * uSize.x / uGuide.x, vLong * 0.5);
  vec2 inward = (clamp(vOff.x, clear, vLong - clear) - vOff.x) * normalize(vec2(dFdx(vOff.x), dFdy(vOff.x)));
  vec2 middle = (vMid.xy * 0.5 + 0.5 + inward / uSize) * uGuide;
  float deep = (vMid.z + dot(inward, vec2(dFdx(vMid.z), dFdy(vMid.z)))) * 0.5 + 0.5;
  float free[2] = float[2](0.0, 0.0);
  for (int k = 0; k < 6; k++) {
    if (free[k / 3] > 0.5) continue;
    ivec2 xy = clamp(ivec2(middle + (way * (k < 3 ? 1.0 : -1.0) + along * float(k % 3 - 1)) * wide), ivec2(0), ivec2(uGuide) - 1);
    if (abs(texelFetch(tGuide, xy, 0).z - vNumber) > 0.5 && texelFetch(tDepth, xy, 0).r > deep) free[k / 3] = 1.0;
  }
  thin = free[0] * free[1] > 0.5 ? 0.3 : 1.0;
  #ifdef KM_SOFT
    // A plate has corners, and no wire has: its edges stay whole.
    if (vRound < 0.5) thin = 1.0;
  #endif
  #endif
  float strength = uStrength * uThere * shows * vHard * thin * mix(1.0, 0.3, smoothstep(uNear, uFar, -at.z));
  gl_FragColor = vec4(uInto * cover * strength, 1.0);
}
`;

/** The drawing: faces almost in the colour of the ground, and the lines over them, fainter where they crowd. */
export const DRAWING = /* glsl */ `
${GUIDE}
uniform sampler2D tEdges;
uniform vec3 uLine;
uniform vec3 uFace;
uniform vec3 uGround;
varying vec2 vUv;
void main() {
  vec4 here = texture2D(tGuide, vUv);
  float line = texture2D(tEdges, vUv).r;
  float crowd = textureLod(tEdges, vUv, 3.5).r;
  line *= mix(1.0, 0.55, smoothstep(0.2, 0.55, crowd));
  vec3 normal = unpackNormal2(here.xy);
  float lit = 0.5 + 0.5 * dot(normal, normalize(vec3(-0.35, 0.8, 0.45)));
  vec3 face = here.w < 0.5 || here.w > 2.5 ? uGround : mix(uGround, uFace, (here.w > 1.5 ? 0.35 : 1.0) * (0.45 + 0.55 * lit));
  gl_FragColor = vec4(mix(face, uLine, line), 1.0);
}
`;

/** The lines alone, over a picture that is there already: those of a drawing, of a real part, and of a fault, each in a colour of its own. The first are fainter where they crowd, as far as `uCrowd` says. */
export const INKED = /* glsl */ `
uniform sampler2D tEdges;
uniform vec3 uLine;
uniform vec3 uCrease;
uniform vec3 uBad;
uniform float uCrowd;
varying vec2 vUv;
void main() {
  vec3 line = texture2D(tEdges, vUv).rgb;
  line.r *= mix(1.0, 0.55, uCrowd * smoothstep(0.2, 0.55, textureLod(tEdges, vUv, 3.5).r));
  float all = 1.0 - (1.0 - line.r) * (1.0 - line.g) * (1.0 - line.b);
  if (all < 0.003) discard;
  gl_FragColor = vec4(mix(mix(uCrease * line.g, uLine, line.r), uBad, line.b) / all, all);
}
`;

/** The faces of a part that is only planned: as `DRAWING` has them, and as much of each copy as is seen. Those that are whole hide what is behind them. */
export const PLANNED_VERTEX = /* glsl */ `
attribute vec2 seen;
varying vec3 vNormalV;
flat varying float vSeen;
void main() {
  #include <beginnormal_vertex>
  #include <defaultnormal_vertex>
  #include <begin_vertex>
  #include <project_vertex>
  vNormalV = transformedNormal;
  vSeen = seen.x;
  #ifdef KM_WHOLE
    bool other = seen.x < 1.0;
  #else
    bool other = seen.x >= 1.0 || seen.x < 0.004;
  #endif
  if (other) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
}
`;
export const PLANNED_FRAGMENT = /* glsl */ `
uniform vec3 uFace;
uniform vec3 uGround;
varying vec3 vNormalV;
flat varying float vSeen;
void main() {
  float lit = 0.5 + 0.5 * dot(normalize(vNormalV), normalize(vec3(-0.35, 0.8, 0.45)));
  gl_FragColor = vec4(mix(uGround, uFace, 0.45 + 0.55 * lit), vSeen);
}
`;

/** Soft shade in every gap (ground truth ambient occlusion, Jimenez 2016, as XeGTAO writes it), at half size: shade and distance. */
export const SHADE = /* glsl */ `
${GUIDE}
uniform float uReach;
uniform float uScale;
uniform vec2 uPixel;
uniform float uTurn;
varying vec2 vUv;
#define SLICES 2
#define STEPS 6
const float PI_ = 3.14159265;
void main() {
  vec4 here = texture2D(tGuide, vUv);
  float depth = texture2D(tDepth, vUv).r;
  if (here.w < 0.5) { gl_FragColor = vec4(1.0, 1e4, 0.0, 1.0); return; }
  vec3 at = viewAt(vUv, depth);
  vec3 view = normalize(-at);
  vec3 normal = unpackNormal2(here.xy);
  float reach = min(uReach * uScale / -at.z, 220.0);
  if (reach < 1.5) { gl_FragColor = vec4(1.0, -at.z, 0.0, 1.0); return; }
  float noise = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + uTurn * 0.61803399);
  float noise2 = fract(noise * 7.13 + uTurn * 0.61803);
  at += view * -at.z * 0.0008;
  float seen = 0.0;
  for (int slice = 0; slice < SLICES; slice++) {
    float phi = (float(slice) + noise) * PI_ / float(SLICES);
    vec2 dir = vec2(cos(phi), sin(phi));
    vec3 dir3 = vec3(dir, 0.0);
    vec3 ortho = dir3 - dot(dir3, view) * view;
    vec3 axis = normalize(cross(ortho, view));
    vec3 flatN = normal - axis * dot(normal, axis);
    float size = length(flatN);
    float cosN = clamp(dot(flatN, view) / size, 0.0, 1.0);
    float n = sign(dot(ortho, flatN)) * acos(cosN);
    float low0 = cos(n + PI_ * 0.5);
    float low1 = cos(n - PI_ * 0.5);
    float high0 = low0;
    float high1 = low1;
    for (int step_ = 0; step_ < STEPS; step_++) {
      float s = (float(step_) + noise2) / float(STEPS);
      s = s * s + 1.2 / reach;
      vec2 off = dir * s * reach * uPixel;
      vec3 a = viewAt(vUv + off, texture2D(tDepth, vUv + off).r) - at;
      vec3 b = viewAt(vUv - off, texture2D(tDepth, vUv - off).r) - at;
      float la = length(a);
      float lb = length(b);
      high0 = max(high0, mix(low0, dot(a / la, view), clamp(2.0 - 2.0 * la / uReach, 0.0, 1.0)));
      high1 = max(high1, mix(low1, dot(b / lb, view), clamp(2.0 - 2.0 * lb / uReach, 0.0, 1.0)));
    }
    float h0 = -acos(clamp(high1, -1.0, 1.0));
    float h1 = acos(clamp(high0, -1.0, 1.0));
    float arc0 = (cosN + 2.0 * h0 * sin(n) - cos(2.0 * h0 - n)) / 4.0;
    float arc1 = (cosN + 2.0 * h1 * sin(n) - cos(2.0 * h1 - n)) / 4.0;
    seen += size * (arc0 + arc1);
  }
  gl_FragColor = vec4(clamp(seen / float(SLICES), 0.03, 1.0), -at.z, 0.0, 1.0);
}
`;

/** Evens out the noise of the shade, never across an edge. */
export const SHADE_BLUR = /* glsl */ `
uniform sampler2D tShade;
uniform vec2 uPixel;
varying vec2 vUv;
void main() {
  vec2 here = texture2D(tShade, vUv).rg;
  float sum = 0.0;
  float weight = 0.0;
  for (int x = -2; x <= 2; x++) for (int y = -2; y <= 2; y++) {
    vec2 there = texture2D(tShade, vUv + vec2(x, y) * uPixel).rg;
    float w = exp(-abs(there.g - here.g) / (here.g * 0.012 + 0.002)) + 1e-4;
    sum += there.r * w;
    weight += w;
  }
  gl_FragColor = vec4(sum / weight, here.g, 0.0, 1.0);
}
`;

/** Smooth edges while the picture moves: each new picture, taken a part of a pixel aside, is mixed into the ones before it, found again where the camera saw them last. */
export const STEADY = /* glsl */ `
${GUIDE}
${PACKED}
uniform sampler2D tFrom;
uniform sampler2D tBefore;
uniform mat4 uToWorld;
uniform mat4 uNow;
uniform mat4 uThen;
uniform vec2 uPixel;
uniform float uFresh;
varying vec2 vUv;
vec4 before(vec2 uv) {
  vec2 at = uv / uPixel;
  vec2 mid = floor(at - 0.5) + 0.5;
  vec2 f = at - mid;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
  vec2 w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f));
  vec2 w3 = f * f * (-0.5 + 0.5 * f);
  vec2 w12 = w1 + w2;
  vec2 p0 = (mid - 1.0) * uPixel;
  vec2 p3 = (mid + 2.0) * uPixel;
  vec2 p12 = (mid + w2 / w12) * uPixel;
  float all = w12.x * w0.y;
  vec4 sum = texture2D(tBefore, vec2(p12.x, p0.y)) * all;
  sum += texture2D(tBefore, vec2(p0.x, p12.y)) * w0.x * w12.y;
  all += w0.x * w12.y;
  sum += texture2D(tBefore, p12) * w12.x * w12.y;
  all += w12.x * w12.y;
  sum += texture2D(tBefore, vec2(p3.x, p12.y)) * w3.x * w12.y;
  all += w3.x * w12.y;
  sum += texture2D(tBefore, vec2(p12.x, p3.y)) * w12.x * w3.y;
  all += w12.x * w3.y;
  return max(sum / all, 0.0);
}
void main() {
  vec4 here = vec4(0.0);
  vec4 sum = vec4(0.0);
  vec4 squares = vec4(0.0);
  float depth = 1.0;
  vec2 at = vUv;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) {
    vec2 uv = vUv + vec2(x, y) * uPixel;
    vec4 c = packed(texture2D(tFrom, uv));
    if (x == 0 && y == 0) here = c;
    sum += c;
    squares += c * c;
    float d = texture2D(tDepth, uv).r;
    if (d < depth) { depth = d; at = uv; }
  }
  vec4 place = uToWorld * vec4(viewAt(at, depth), 1.0);
  vec4 now = uNow * place;
  vec4 then = uThen * place;
  vec2 uv = vUv - (now.xy / now.w - then.xy / then.w) * 0.5;
  if (uFresh > 0.5 || uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) { gl_FragColor = here; return; }
  vec4 middle = sum / 9.0;
  vec4 spread = sqrt(max(squares / 9.0 - middle * middle, 0.0)) * 1.3 + 0.004;
  vec4 old = clamp(before(uv), middle - spread, middle + spread);
  // The faster it moves, the less the older pictures know: what stood behind a wire is new.
  float went = length((uv - vUv) / uPixel);
  gl_FragColor = mix(old, here, mix(0.18, 0.75, smoothstep(0.5, 5.0, went)));
}
`;

/** Half the size, softly. The first time only what is brighter than `uOver` stays. */
export const SMALLER = /* glsl */ `
${PACKED}
uniform sampler2D tFrom;
uniform vec2 uPixel;
uniform float uOver;
varying vec2 vUv;
vec3 take(vec2 off) {
  vec4 from = texture2D(tFrom, vUv + off * uPixel);
  if (uOver <= 0.0) return from.rgb;
  vec3 c = unpacked(from).rgb;
  float bright = max(c.r, max(c.g, c.b));
  return min(c * max(bright - uOver, 0.0) / max(bright, 1e-4), vec3(24.0));
}
void main() {
  vec3 sum = take(vec2(0.0)) * 0.25;
  sum += (take(vec2(1.0, 1.0)) + take(vec2(-1.0, 1.0)) + take(vec2(1.0, -1.0)) + take(vec2(-1.0, -1.0))) * 0.125;
  sum += (take(vec2(2.0, 0.0)) + take(vec2(-2.0, 0.0)) + take(vec2(0.0, 2.0)) + take(vec2(0.0, -2.0))) * 0.0625;
  gl_FragColor = vec4(sum, 1.0);
}
`;

/** Twice the size, softly, added to what is there. */
export const BIGGER = /* glsl */ `
uniform sampler2D tFrom;
uniform vec2 uPixel;
varying vec2 vUv;
void main() {
  vec3 sum = texture2D(tFrom, vUv).rgb * 0.25;
  sum += (texture2D(tFrom, vUv + uPixel * vec2(1.0, 0.0)).rgb + texture2D(tFrom, vUv - uPixel * vec2(1.0, 0.0)).rgb + texture2D(tFrom, vUv + uPixel * vec2(0.0, 1.0)).rgb + texture2D(tFrom, vUv - uPixel * vec2(0.0, 1.0)).rgb) * 0.125;
  sum += (texture2D(tFrom, vUv + uPixel).rgb + texture2D(tFrom, vUv - uPixel).rgb + texture2D(tFrom, vUv + uPixel * vec2(1.0, -1.0)).rgb + texture2D(tFrom, vUv + uPixel * vec2(-1.0, 1.0)).rgb) * 0.0625;
  gl_FragColor = vec4(sum, 1.0);
}
`;

/** The picture as it is, or `uPack`ed, ready to be added up. */
export const COPY = /* glsl */ `
${PACKED}
uniform sampler2D tFrom;
uniform bool uPack;
varying vec2 vUv;
void main() {
  vec4 c = texture2D(tFrom, vUv);
  gl_FragColor = uPack ? packed(c) : c;
}
`;

/**
 * A packed picture to screen colours, once: made as sharp as it was drawn, the glow of what is very bright, the tone, and a hair of grain, which hides the
 * steps between dark greys. `uFilm` darkens the corners as a lens does and adds the grain, and `uPunch` gives more
 * contrast and colour than the tone does. What is see-through stays so: the page shows behind it.
 */
export const FINISH = /* glsl */ `
#include <tonemapping_pars_fragment>
${PACKED}
uniform sampler2D tFrom;
uniform sampler2D tGlow;
uniform float uGlow;
uniform float uAspect;
uniform float uFilm;
uniform float uPunch;
uniform bool uSoft;
uniform float uSharp;
varying vec2 vUv;
// The pixel beside this one, or this one where nothing is there.
vec3 beside(ivec2 way, vec3 here) {
  vec4 c = texelFetch(tFrom, clamp(ivec2(gl_FragCoord.xy) + way, ivec2(0), textureSize(tFrom, 0) - 1), 0);
  return c.a < 0.01 ? here : c.rgb / c.a;
}
// Brings back what adding up pictures softens, as far as no pixel gets brighter or darker than those around it can be.
vec3 sharp(vec3 here) {
  vec3 up = beside(ivec2(0, 1), here);
  vec3 down = beside(ivec2(0, -1), here);
  vec3 left = beside(ivec2(-1, 0), here);
  vec3 right = beside(ivec2(1, 0), here);
  vec3 least = min(min(up, down), min(left, right));
  vec3 most = max(max(up, down), max(left, right));
  vec3 room = max(-least / max(4.0 * most, 1e-4), (1.0 - most) / min(4.0 * least - 4.0, -1e-4));
  // A lone speck, which is no edge, is left as it is.
  float speck = dot(abs((up + down + left + right) * 0.25 - here), vec3(1.0)) / max(dot(max(most, here) - min(least, here), vec3(1.0)), 1e-3);
  float lobe = clamp(max(room.r, max(room.g, room.b)), -0.1875, 0.0) * uSharp * (1.0 - 0.75 * smoothstep(0.35, 0.8, speck));
  return clamp((here + lobe * (up + down + left + right)) / (1.0 + 4.0 * lobe), 0.0, 0.999);
}
void main() {
  vec4 from = texture2D(tFrom, vUv);
  vec3 c = unpacked(vec4(sharp(from.rgb / max(from.a, 1e-4)), 1.0)).rgb + texture2D(tGlow, vUv).rgb * uGlow;
  vec2 m = (vUv - 0.5) * vec2(min(uAspect, 1.6), 1.0);
  c *= mix(1.0, 1.0 - 0.58 * uFilm, smoothstep(0.3, 1.0, length(m)));
  c = uSoft ? AgXToneMapping(c) : ACESFilmicToneMapping(c);
  c = mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, 1.0 + 0.2 * uPunch);
  c = sRGBTransferOETF(vec4(max(c, 0.0), 1.0)).rgb;
  c = clamp(mix(c, c * c * (3.0 - 2.0 * c), 0.58 * uPunch), 0.0, 1.0);
  float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
  gl_FragColor = vec4(clamp(c + grain * 0.006 * uFilm, 0.0, 1.0) * from.a, from.a);
}
`;

/** What lies over the picture, such as the selected part's mark, in its own colours. */
export const OVER = /* glsl */ `
uniform sampler2D tFrom;
varying vec2 vUv;
void main() {
  // It has one sample a pixel: at an edge, such as behind the wires of a fence, its neighbours smooth it.
  vec2 more = 1.0 / vec2(textureSize(tFrom, 0));
  vec4 c = texture2D(tFrom, vUv);
  vec4 soft = vec4(0.0);
  float least = 1.0;
  float most = 0.0;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) {
    vec4 there = texture2D(tFrom, vUv + vec2(x, y) * more);
    soft += there * (x == 0 ? 0.5 : 0.25) * (y == 0 ? 0.5 : 0.25);
    least = min(least, there.a);
    most = max(most, there.a);
  }
  if (most - least > 0.2) c = soft;
  if (c.a < 0.002) discard;
  gl_FragColor = vec4(sRGBTransferOETF(vec4(min(c.rgb / c.a, 1.0), 1.0)).rgb, c.a);
}
`;

/** Cloudy noise that repeats, for worn floors and uneven metal: two clouds, streaks along x, and specks. */
export const NOISE = /* glsl */ `
varying vec2 vUv;
float hash(vec2 p, float seed) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973) + seed); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float value(vec2 p, vec2 period, float seed) {
  vec2 i = floor(p);
  vec2 f = p - i;
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = hash(mod(i, period), seed);
  float b = hash(mod(i + vec2(1.0, 0.0), period), seed);
  float c = hash(mod(i + vec2(0.0, 1.0), period), seed);
  float d = hash(mod(i + vec2(1.0, 1.0), period), seed);
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float clouds(vec2 uv, vec2 period, float seed) {
  float sum = 0.0;
  float share = 0.5;
  for (int octave = 0; octave < 7; octave++) {
    sum += share * value(uv * period, period, seed + float(octave) * 0.37);
    period *= 2.0;
    share *= 0.54;
  }
  return sum;
}
void main() {
  float one = clouds(vUv, vec2(4.0), 0.13);
  float two = clouds(vUv + vec2(one * 0.12, 0.0), vec2(5.0), 0.71);
  float streaks = value(vUv * vec2(6.0, 300.0), vec2(6.0, 300.0), 0.4) * 0.6 + value(vUv * vec2(12.0, 700.0), vec2(12.0, 700.0), 0.9) * 0.4;
  float specks = value(vUv * 420.0, vec2(420.0), 0.55) * value(vUv * 97.0, vec2(97.0), 0.25);
  gl_FragColor = vec4(clamp((one - 0.52) * 1.9 + 0.5, 0.0, 1.0), clamp((two - 0.52) * 1.9 + 0.5, 0.0, 1.0), streaks, specks);
}
`;
