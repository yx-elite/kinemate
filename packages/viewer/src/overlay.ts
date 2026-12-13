import { CanvasTexture, Color, Group, InstancedMesh, type Material, Matrix4, Mesh, SRGBColorSpace } from "three";
import type { Piece } from "./part-index.ts";

/** Where copy `copy` of `mesh` stands, written to `target`. */
export type PlaceOf = (mesh: InstancedMesh, copy: number, target: Matrix4) => Matrix4;

const ownPlace: PlaceOf = (mesh, copy, target) => mesh.getMatrixAt(copy, target);

/**
 * Pieces of a model drawn once more right where they stand, in `material`, in a group of their own.
 * `material` is one for every piece, or made for each mesh from that mesh:
 * a mesh drawn once gets one mesh, and the chosen copies of a mesh drawn many times share one, so
 * they cost one draw. The model's own meshes and materials stay as they are, so taking the overlay
 * away costs nothing. Clicks never meet it: it is not part of the model.
 */
export function createOverlay(material: Material | ((mesh: Mesh) => Material | Material[])) {
  const paint = (mesh: Mesh) => (typeof material === "function" ? material(mesh) : material);
  const group = new Group();
  const place = new Matrix4();
  /** Stands `copy` where `mesh` stands now, for good. */
  const onTopOf = <Copy extends Mesh>(copy: Copy, mesh: Mesh) => Object.assign(copy, { matrixAutoUpdate: false, matrixWorldNeedsUpdate: true, matrix: mesh.matrixWorld.clone() });
  /** Each drawn mesh with the mesh it stands on, and for one drawn many times the copies it draws. */
  let drawnOn: { drawn: Mesh; mesh: Mesh; copies?: readonly number[] }[] = [];
  let placed = ownPlace;
  const clear = () => {
    for (const drawn of group.children) if (drawn instanceof InstancedMesh) drawn.dispose();
    group.clear();
    drawnOn = [];
  };
  return {
    /** Add this to the scene. */
    group,
    /** Whether anything is drawn. */
    get shown() {
      return group.children.length > 0;
    },
    /**
     * Draws `pieces`, and nothing else. The model must stand where it will be drawn. `placeOf` says
     * where a copy stands, also one the model hides.
     */
    show(pieces: readonly Piece[], placeOf: PlaceOf = ownPlace) {
      clear();
      placed = placeOf;
      const copies = new Map<InstancedMesh, number[]>();
      for (const { mesh, copy } of pieces) {
        if (mesh instanceof InstancedMesh && copy !== undefined) {
          const chosen = copies.get(mesh);
          if (chosen) chosen.push(copy);
          else copies.set(mesh, [copy]);
        } else {
          const drawn = onTopOf(new Mesh(mesh.geometry, paint(mesh)), mesh);
          group.add(drawn);
          drawnOn.push({ drawn, mesh });
        }
      }
      for (const [mesh, chosen] of copies) {
        const drawn = onTopOf(new InstancedMesh(mesh.geometry, paint(mesh), chosen.length), mesh);
        chosen.forEach((copy, at) => drawn.setMatrixAt(at, placeOf(mesh, copy, place)));
        group.add(drawn);
        drawnOn.push({ drawn, mesh, copies: chosen });
      }
    },
    /** Stands what is drawn where its pieces stand now, such as after they moved, without drawing it again. */
    follow() {
      for (const { drawn, mesh, copies } of drawnOn) {
        drawn.matrix.copy(mesh.matrixWorld);
        drawn.matrixWorldNeedsUpdate = true;
        if (!copies) continue;
        const many = drawn as InstancedMesh;
        copies.forEach((copy, at) => many.setMatrixAt(at, placed(mesh as InstancedMesh, copy, place)));
        many.instanceMatrix.needsUpdate = true;
        many.boundingSphere = null;
      }
    },
    clear,
  };
}

/**
 * A shading picture for an overlay's matcap material: a ball seen from the front, in `colour`. Its
 * middle is a face turned toward you, its rim the outline, where the surface turns away. Each stop
 * is where it sits from the middle (0) to the rim (1), how far its colour turns to white, and how
 * much of it shows: the ball's see-through-ness is its alpha.
 */
export function shadingBall(colour: string, stops: readonly (readonly [at: number, white: number, alpha: number])[]): CanvasTexture {
  const size = 128;
  const canvas = Object.assign(document.createElement("canvas"), { width: size, height: size });
  const context = canvas.getContext("2d")!;
  const base = new Color(colour);
  const shade = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [at, white, alpha] of stops) {
    const { r, g, b } = base.clone().lerp(new Color(1, 1, 1), white);
    shade.addColorStop(at, `rgb(${r * 255} ${g * 255} ${b * 255} / ${alpha})`);
  }
  context.fillStyle = shade;
  context.fillRect(0, 0, size, size);
  const ball = new CanvasTexture(canvas);
  ball.colorSpace = SRGBColorSpace;
  return ball;
}
