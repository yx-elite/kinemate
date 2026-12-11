import { CanvasTexture, CircleGeometry, Mesh, MeshStandardMaterial } from "three";

/**
 * A round floor under the machine, as in a photo studio: seen at an angle, its far edge is the
 * rounded line where the floor meets the wall. `colour` is the floor's own colour, lit like the
 * machine, `opacity` how much of the stage behind it it hides, and `soft` whether its edge melts
 * away slowly instead of ending in a clear line.
 */
export type Floor = { colour: string; opacity: number; soft: boolean };

/** How wide the floor is, in the model's radiuses. Wide enough to reach past every shadow. */
export const DISC_RADIUSES = 3;

/** Where the edge starts to fade, as a share of the radius: a clear line, or a slow melt. */
const FADE_FROM = { clear: 0.96, soft: 0.2 };

/** A square picture of a round edge for `alphaMap`: white (seen) inside `from`, fading to black (gone) at the rim. */
function edge(from: number): CanvasTexture {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const paint = canvas.getContext("2d")!;
  const rim = paint.createRadialGradient(size / 2, size / 2, (size / 2) * from, size / 2, size / 2, size / 2);
  // Smooth at both ends, so the fade has no ring where it starts.
  for (const [at, seen] of [[0, 1], [0.25, 0.86], [0.5, 0.5], [0.75, 0.14], [1, 0]]) rim.addColorStop(at, `rgb(${Math.round(255 * seen)} ${Math.round(255 * seen)} ${Math.round(255 * seen)})`);
  paint.fillStyle = rim;
  paint.fillRect(0, 0, size, size);
  return new CanvasTexture(canvas);
}

/** The floor disc of one stage. It lies in the XY plane, Z up, as the workspace's floor. */
export function createFloorDisc() {
  const edges = { clear: edge(FADE_FROM.clear), soft: edge(FADE_FROM.soft) };
  // It never writes depth: the floor grid and the shadow lie on it without fighting it.
  const material = new MeshStandardMaterial({ roughness: 0.9, metalness: 0, transparent: true, depthWrite: false, alphaMap: edges.clear });
  const mesh = new Mesh(new CircleGeometry(1, 128), material);
  mesh.visible = false;
  // Drawn before everything else that is see-through, so the grid and the shadow lie on top of it.
  mesh.renderOrder = -1;
  return {
    mesh,
    /** Shows `floor`, or no floor. */
    show(floor: Floor | null) {
      mesh.visible = floor !== null;
      if (!floor) return;
      material.color.set(floor.colour);
      material.opacity = floor.opacity;
      material.alphaMap = floor.soft ? edges.soft : edges.clear;
      material.needsUpdate = true;
    },
    dispose() {
      mesh.geometry.dispose();
      material.dispose();
      edges.clear.dispose();
      edges.soft.dispose();
    },
  };
}
