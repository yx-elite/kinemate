import { Color, type Material, MeshDepthMaterial } from "three";

// All copies of a part are drawn at once, but while the machine goes together one copy is there before another. The
// attribute `seen` says how much of each is seen: first of its body, then of its edges.

/** A copy that is not there is laid outside the picture, where the graphics chip leaves it out. */
const hide = (least: string) => /* glsl */ `
  #include <project_vertex>
  if (seen.x <= ${least}) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
`;

/** A body on paper has the paper's colour, as on the page's drawing, so it covers what is under it. What you see through is not there yet. */
const TURN = /* glsl */ `
  #ifdef OPAQUE
    gl_FragColor.rgb = mix(uPaper, gl_FragColor.rgb, uSolid);
  #else
    gl_FragColor.a *= uSolid;
  #endif
`;

type Compiled = Parameters<Material["onBeforeCompile"]>[0];

/** What the bodies of a stage share while the machine rises out of its drawing: how far they have turned from the `paper` they are drawn on into solids. */
export type Paper = { uSolid: { value: number }; uPaper: { value: Color } };
export const newPaper = (): Paper => ({ uSolid: { value: 1 }, uPaper: { value: new Color() } });

function fade(shader: Compiled) {
  shader.vertexShader = `attribute vec2 seen;\nvarying float vSeen;\n${shader.vertexShader.replace("#include <project_vertex>", `vSeen = seen.x;\n${hide("0.0")}`)}`;
  shader.fragmentShader = `uniform float uSolid;\nuniform vec3 uPaper;\nvarying float vSeen;\n${shader.fragmentShader.replace("#include <color_fragment>", "#include <color_fragment>\n  diffuseColor.a *= vSeen;").replace("#include <dithering_fragment>", `#include <dithering_fragment>\n${TURN}`)}`;
}
/** One that is mostly there throws a shadow. */
function cast(shader: Compiled) {
  shader.vertexShader = `attribute vec2 seen;\n${shader.vertexShader.replace("#include <project_vertex>", hide("0.5"))}`;
}

/** Has `material` draw as much of each copy as its `seen` says, as far as the stage's `paper` has turned. */
export function onlySeen<T extends Material>(material: T, paper: Paper): T {
  material.onBeforeCompile = (shader) => {
    fade(shader);
    Object.assign(shader.uniforms, paper);
  };
  // One program for all parts: how it is made is the same for each.
  material.customProgramCacheKey = () => "seen";
  return material;
}
/** What the copies throw a shadow with. */
export function castSeen(): MeshDepthMaterial {
  const material = new MeshDepthMaterial();
  material.onBeforeCompile = cast;
  return material;
}
