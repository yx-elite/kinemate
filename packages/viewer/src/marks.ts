import { stageMark } from "@kinemate/design/tokens";
import { type CanvasTexture, MeshMatcapMaterial } from "three";
import { createOverlay, shadingBall } from "./overlay.ts";
import type { Piece } from "./part-index.ts";

/**
 * How the selected part blinks, once every `seconds`. Dim, it is see-through: `dim` of its cover
 * shows, so the part's own shading comes through. Bright, it covers fully and turns `white` of the
 * way to white. Without the blink it holds at `still` between the two. It never darkens the lime,
 * which would turn it olive.
 */
const GLOW = { dim: 0.3, white: 0.12, still: 0.6, seconds: 1.4 };

/**
 * The selected part's shading, as a ball seen from the front: a face turned toward you is a thin
 * pale lime you can see the part through, one at an angle fuller lime, and the outline, where the
 * surface turns away, almost solid bright lime: the glow. The ball's see-through-ness is its alpha.
 * It is not lit by the stage's sun, which would wash lime out to cream.
 */
function glowBall(): CanvasTexture {
  return shadingBall(stageMark.lime, [
    [0, 0.35, 0.7],
    [0.7, 0.1, 0.8],
    [0.88, 0, 0.92],
    [1, 0.25, 1],
  ]);
}

/**
 * The mark on the selected part: its pieces drawn once more right on top of themselves (an
 * overlay), in see-through lime that glows at the outline and blinks. Its shading keeps the part's
 * shape. The model's own materials stay as they are, so taking the mark away costs nothing.
 */
export function createMarks() {
  const ball = glowBall();
  // The mark lies on the very surface it marks: drawn a hair toward the camera, it never flickers.
  // It leaves the depth alone, so the part's far side, hidden by the part itself, stays hidden.
  const tint = new MeshMatcapMaterial({
    matcap: ball,
    toneMapped: false,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const glow = { value: GLOW.still };
  tint.onBeforeCompile = (shader) => {
    shader.uniforms.glow = glow;
    const blend = [
      `outgoingLight = mix(outgoingLight, vec3(1.0), glow * ${GLOW.white.toFixed(2)});`,
      `diffuseColor.a *= matcapColor.a * mix(${GLOW.dim.toFixed(2)}, 1.0, glow);`,
      "#include <opaque_fragment>",
    ].join("\n");
    shader.fragmentShader = `uniform float glow;\n${shader.fragmentShader.replace("#include <opaque_fragment>", blend)}`;
  };
  const overlay = createOverlay(tint);
  return {
    /** Add this to the scene. */
    group: overlay.group,
    /** Whether a part is marked. */
    get shown() {
      return overlay.shown;
    },
    /** Sets the glow for the moment `now`, in milliseconds, on its way from dim to bright and back. */
    blink(now: number) {
      glow.value = 0.5 - 0.5 * Math.cos((2 * Math.PI * now) / 1000 / GLOW.seconds);
    },
    /** Marks `pieces`, and nothing else. The model must stand where it will be drawn. */
    show: (pieces: Piece[]) => overlay.show(pieces),
    /** Keeps the mark on its pieces after they moved, without drawing it again. The model must stand where it will be drawn. */
    follow: () => overlay.follow(),
    dispose() {
      overlay.clear();
      tint.dispose();
      ball.dispose();
    },
  };
}
