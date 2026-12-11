import { stageMark } from "@kinemate/design/tokens";
import { CanvasTexture, Color, Group, InstancedMesh, Matrix4, Mesh, MeshMatcapMaterial, SRGBColorSpace } from "three";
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
  const size = 128;
  const canvas = Object.assign(document.createElement("canvas"), { width: size, height: size });
  const context = canvas.getContext("2d")!;
  const lime = new Color(stageMark.lime);
  const paler = (by: number, alpha: number) => {
    const { r, g, b } = lime.clone().lerp(new Color(1, 1, 1), by);
    return `rgb(${r * 255} ${g * 255} ${b * 255} / ${alpha})`;
  };
  const shade = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  shade.addColorStop(0, paler(0.35, 0.7));
  shade.addColorStop(0.7, paler(0.1, 0.8));
  shade.addColorStop(0.88, paler(0, 0.92));
  shade.addColorStop(1, paler(0.25, 1));
  context.fillStyle = shade;
  context.fillRect(0, 0, size, size);
  const ball = new CanvasTexture(canvas);
  ball.colorSpace = SRGBColorSpace;
  return ball;
}

/**
 * The mark on the selected part: its pieces drawn once more right on top of themselves, in
 * see-through lime that glows at the outline and blinks. Its shading keeps the part's shape. The model's own
 * materials stay as they are, so taking the mark away costs nothing.
 */
export function createMarks() {
  const group = new Group();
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
  const place = new Matrix4();
  /** Stands `mark` where `mesh` stands now, for good. */
  const onTopOf = <Mark extends Mesh>(mark: Mark, mesh: Mesh) => Object.assign(mark, { matrixAutoUpdate: false, matrixWorldNeedsUpdate: true, matrix: mesh.matrixWorld.clone() });
  const clear = () => {
    for (const mark of group.children) if (mark instanceof InstancedMesh) mark.dispose();
    group.clear();
  };
  return {
    /** Add this to the scene. */
    group,
    /** Whether a part is marked. */
    get shown() {
      return group.children.length > 0;
    },
    /** Sets the glow for the moment `now`, in milliseconds, on its way from dim to bright and back. */
    blink(now: number) {
      glow.value = 0.5 - 0.5 * Math.cos((2 * Math.PI * now) / 1000 / GLOW.seconds);
    },
    /** Marks `pieces`, and nothing else. The model must stand where it will be drawn. */
    show(pieces: Piece[]) {
      clear();
      /** The chosen copies of each mesh that is drawn many times: one mark draws them all. */
      const copies = new Map<InstancedMesh, number[]>();
      for (const { mesh, copy } of pieces) {
        if (mesh instanceof InstancedMesh && copy !== undefined) {
          const chosen = copies.get(mesh);
          if (chosen) chosen.push(copy);
          else copies.set(mesh, [copy]);
        } else group.add(onTopOf(new Mesh(mesh.geometry, tint), mesh));
      }
      for (const [mesh, chosen] of copies) {
        const mark = onTopOf(new InstancedMesh(mesh.geometry, tint, chosen.length), mesh);
        chosen.forEach((copy, at) => {
          mesh.getMatrixAt(copy, place);
          mark.setMatrixAt(at, place);
        });
        group.add(mark);
      }
    },
    dispose() {
      clear();
      tint.dispose();
      ball.dispose();
    },
  };
}
