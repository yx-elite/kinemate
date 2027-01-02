import { stageGrid } from "@kinemate/design/tokens";
import { Color, DoubleSide, Mesh, PlaneGeometry, ShaderMaterial, ShadowMaterial, Vector2, Vector3 } from "three";

// The floor grid: lines at real distances from the workspace's origin, in steps of ten. Squares
// of 100 mm inside squares of 1 m, and so on. As you zoom in, the next smaller squares fade in,
// like in a design program. Later work stands on the same floor: a path is a line on it, and a
// second module is placed on it by its position.

/** Squares smaller than this many pixels are left out. */
const LEAST_SQUARE = 12;
/** The smallest squares ever drawn: 1 mm. */
const SMALLEST = 0.001;
/** On a drawing the squares you notice are this wide at least, in pixels. Ones that come are seen from half of that, and go from this wide on. */
const NOTICED = 40;
const GOES = 80;
/** How far the grid reaches from the model's centre, in model radiuses. It fades out on the way. */
const REACH = 5;
/** How wide the grid is under a drawing, in the same measure: wider than any window over the smallest drawing. */
const SHEET = 16;

/** Which squares to draw: the smallest are `step` metres wide and show at strength `fade`, 0 to 1. */
export type Squares = { step: number; fade: number };

/** The squares for a view where one pixel at the model covers `metresPerPixel`. */
export function squaresFor(metresPerPixel: number): Squares {
  const level = Math.max(Math.log10(LEAST_SQUARE * metresPerPixel), Math.log10(SMALLEST));
  const whole = Math.ceil(level);
  return { step: 10 ** whole, fade: whole - level };
}

/** Lines at every `size` metres: how strong they are, from 0 as the thin ones to 1 as the thick ones, and how much of them is there. */
export type Lines = { size: number; thick: number; there: number };
const ramp = (from: number, to: number, at: number) => Math.min(1, Math.max(0, (at - from) / (to - from)));
/**
 * The same squares under a drawing, with those of 2 and 5 in between, so the ones you notice stay 40 to 80 pixels wide or so at any zoom. Zoom in and smaller ones come up
 * softly between them. Lines that are on no line of the next squares, such as those of 50 beside those of 20, go as those come.
 */
export function sheetLinesFor(metresPerPixel: number): Lines[] {
  const ten = 10 ** Math.ceil(Math.log10(Math.max((NOTICED / 2) * metresPerPixel, SMALLEST)) - 1e-9);
  const wide = (size: number) => size / metresPerPixel;
  const comes = (size: number) => ramp(NOTICED / 2, NOTICED, wide(size));
  const fives = (size: number) => comes(size) * (1 - ramp(GOES, 2.5 * NOTICED, wide(size)));
  return [
    { size: ten * 100, thick: 1, there: 1 },
    { size: ten * 10, thick: HALF + (1 - HALF) * ramp(5 * NOTICED, 10 * NOTICED, wide(ten * 10)), there: 1 },
    { size: ten * 2, thick: HALF, there: comes(ten * 2) },
    { size: ten, thick: HALF, there: comes(ten) },
    { size: ten / 2, thick: HALF, there: fives(ten / 2) },
    // They come while those of 5 go.
    { size: ten / 5, thick: HALF, there: ramp(GOES / 2.5, NOTICED, wide(ten / 5)) },
  ].map((one) => (one.size < SMALLEST - 1e-9 ? { ...one, there: 0 } : one));
}
/** How strong the squares you notice are, between the thin lines and the thick ones. */
const HALF = 0.5;

/** The size in metres of the smallest squares you can really see: very faint ones don't count. */
export const squareSeen = ({ step, fade }: Squares) => (fade >= 0.15 ? step : step * 10);

/** A length the way the screens write it: millimetres below a metre. */
export const lengthText = (metres: number) => (metres < 1 ? `${Math.round(metres * 1000)} mm` : `${Math.round(metres)} m`);

const VERTEX = /* glsl */ `
  varying vec2 vAt;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vAt = world.xy;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const FRAGMENT = /* glsl */ `
  uniform vec3 uColour;
  uniform vec2 uCentre;
  uniform float uStep;
  uniform float uFade;
  uniform float uThin;
  uniform float uThick;
  uniform float uReach;
  uniform float uShows;
  uniform float uSpread;
  uniform vec3 uSheet[6];
  varying vec2 vAt;

  // How much of this pixel is a line of the squares \`size\` wide: one pixel wide at any zoom.
  float lines(float size) {
    vec2 at = vAt / size;
    vec2 pixel = fwidth(at);
    vec2 away = abs(fract(at - 0.5) - 0.5) / pixel;
    float line = 1.0 - min(min(away.x, away.y), 1.0);
    // Far away the squares get smaller than a pixel and would shimmer, so they fade out.
    return line * (1.0 - smoothstep(0.25, 0.6, max(pixel.x, pixel.y)));
  }

  void main() {
    float small = lines(uStep) * uThin * uFade;
    float middle = lines(uStep * 10.0) * mix(uThin, uThick, uFade);
    float large = lines(uStep * 100.0) * uThick;
    float strength = max(max(small, middle), large);
    if (uSpread > 0.0) {
      float sheet = 0.0;
      for (int k = 0; k < 6; k++) sheet = max(sheet, lines(uSheet[k].x) * mix(uThin, uThick, uSheet[k].y) * uSheet[k].z);
      strength = mix(strength, sheet, uSpread);
    }
    strength *= uShows * max(uSpread, 1.0 - smoothstep(0.35, 1.0, distance(vAt, uCentre) / uReach));
    if (strength < 0.004) discard;
    gl_FragColor = vec4(uColour, strength);
    #include <colorspace_fragment>
  }
`;

export type FloorGrid = {
  mesh: Mesh;
  /** Lays the grid on the floor at height `z`, around a model with this centre and radius. */
  place(centre: { x: number; y: number }, z: number, radius: number): void;
  /** Picks the squares for the zoom. Says how wide the smallest squares you can see are, in metres. */
  zoom(metresPerPixel: number): number;
  /** How strong it is, and how much of it goes on past where it fades out, as far as anyone sees: under a drawing it is the whole sheet. */
  show(strength: number, spread: number): void;
  setDark(dark: boolean): void;
  dispose(): void;
};

export function createFloorGrid(dark: boolean): FloorGrid {
  const uniforms = {
    uColour: { value: new Color() },
    uCentre: { value: new Vector2() },
    uStep: { value: 0.1 },
    uFade: { value: 1 },
    uThin: { value: 0 },
    uThick: { value: 0 },
    uReach: { value: 1 },
    uShows: { value: 1 },
    uSpread: { value: 0 },
    uSheet: { value: Array.from({ length: 6 }, () => new Vector3(1, 0, 0)) },
  };
  // Both sides, so the floor shows from below too if a later view allows it. It never hides the
  // model: it writes no depth.
  const material = new ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false, side: DoubleSide });
  const mesh = new Mesh(new PlaneGeometry(1, 1), material);
  mesh.visible = false;
  /** As wide as the floor needs it, and as wide as a sheet does. */
  const size = () => mesh.scale.setScalar(uniforms.uReach.value * (uniforms.uSpread.value > 0 ? SHEET : 2));
  const setDark = (next: boolean) => {
    const { line, thin, thick } = stageGrid[next ? "dark" : "light"];
    uniforms.uColour.value.set(line);
    uniforms.uThin.value = thin;
    uniforms.uThick.value = thick;
  };
  setDark(dark);
  return {
    mesh,
    place(centre, z, radius) {
      uniforms.uCentre.value.set(centre.x, centre.y);
      uniforms.uReach.value = radius * REACH;
      mesh.position.set(centre.x, centre.y, z);
      size();
    },
    zoom(metresPerPixel) {
      const squares = squaresFor(metresPerPixel);
      uniforms.uStep.value = squares.step;
      uniforms.uFade.value = squares.fade;
      sheetLinesFor(metresPerPixel).forEach(({ size, thick, there }, k) => uniforms.uSheet.value[k]!.set(size, thick, there));
      return squareSeen(squares);
    },
    show(strength, spread) {
      uniforms.uShows.value = strength;
      uniforms.uSpread.value = spread;
      size();
    },
    setDark,
    dispose() {
      mesh.geometry.dispose();
      material.dispose();
    },
  };
}

/** The floor under the grid, 1 by 1 m, seen only where a shadow falls on it, at this strength. */
export function createShadowFloor(opacity: number) {
  const material = new ShadowMaterial({ opacity });
  const mesh = new Mesh(new PlaneGeometry(1, 1), material);
  mesh.receiveShadow = true;
  return { mesh, material };
}

/**
 * How far under the floor's height the grid and the shadow lie, in model radiuses: neither flickers against the machine's
 * feet, and the grid shows on the shadow. What a stage has under them lies lower.
 */
const UNDER = { grid: 0.0005, shadow: 0.001 };

/** Lays the shadow floor and the grid under a machine with this `centre` and `radius`, at the height `z`. */
export function layFloor(shadow: Mesh, grid: FloorGrid, centre: Vector3, radius: number, z: number) {
  shadow.scale.setScalar(radius * 8);
  shadow.position.set(centre.x, centre.y, z - radius * UNDER.shadow);
  grid.place(centre, z - radius * UNDER.grid, radius);
}
