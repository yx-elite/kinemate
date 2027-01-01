import { stageGrid } from "@kinemate/design/tokens";
import { Color, DoubleSide, Mesh, PlaneGeometry, ShaderMaterial, ShadowMaterial, Vector2, type Vector3 } from "three";

// The floor grid: lines at real distances from the workspace's origin, in steps of ten. Squares
// of 100 mm inside squares of 1 m, and so on. As you zoom in, the next smaller squares fade in,
// like in a design program. Later work stands on the same floor: a path is a line on it, and a
// second module is placed on it by its position.

/** Squares smaller than this many pixels are left out. */
const LEAST_SQUARE = 12;
/** The smallest squares ever drawn: 1 mm. */
const SMALLEST = 0.001;
/** How far the grid reaches from the model's centre, in model radiuses. It fades out on the way. */
const REACH = 5;

/** Which squares to draw: the smallest are `step` metres wide and show at strength `fade`, 0 to 1. */
export type Squares = { step: number; fade: number };

/** The squares for a view where one pixel at the model covers `metresPerPixel`. */
export function squaresFor(metresPerPixel: number): Squares {
  const level = Math.max(Math.log10(LEAST_SQUARE * metresPerPixel), Math.log10(SMALLEST));
  const whole = Math.ceil(level);
  return { step: 10 ** whole, fade: whole - level };
}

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
    strength *= 1.0 - smoothstep(0.35, 1.0, distance(vAt, uCentre) / uReach);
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
  };
  // Both sides, so the floor shows from below too if a later view allows it. It never hides the
  // model: it writes no depth.
  const material = new ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false, side: DoubleSide });
  const mesh = new Mesh(new PlaneGeometry(1, 1), material);
  mesh.visible = false;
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
      mesh.scale.setScalar(radius * REACH * 2);
    },
    zoom(metresPerPixel) {
      const squares = squaresFor(metresPerPixel);
      uniforms.uStep.value = squares.step;
      uniforms.uFade.value = squares.fade;
      return squareSeen(squares);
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
