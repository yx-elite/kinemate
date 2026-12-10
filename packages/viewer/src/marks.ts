import { Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial } from "three";
import type { Piece } from "./part-index.ts";

/** How strongly the selected part takes the mark's colour. */
const TINT = 0.45;

/**
 * The mark on the selected part: its pieces drawn once more, in one flat colour you can see
 * through, right on top of themselves. The model's own materials stay as they are, so taking the
 * mark away costs nothing.
 */
export function createMarks(colour: string) {
  const group = new Group();
  // The mark lies on the very surface it marks: drawn a hair toward the camera, it never flickers.
  const tint = new MeshBasicMaterial({ color: colour, transparent: true, opacity: TINT, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, toneMapped: false });
  const place = new Matrix4();
  const clear = () => {
    for (const mark of group.children) if (mark instanceof InstancedMesh) mark.dispose();
    group.clear();
  };
  return {
    /** Add this to the scene. */
    group,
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
        } else group.add(Object.assign(new Mesh(mesh.geometry, tint), { matrixAutoUpdate: false, matrixWorldNeedsUpdate: true, matrix: mesh.matrixWorld.clone() }));
      }
      for (const [mesh, chosen] of copies) {
        const mark = Object.assign(new InstancedMesh(mesh.geometry, tint, chosen.length), { matrixAutoUpdate: false, matrixWorldNeedsUpdate: true, matrix: mesh.matrixWorld.clone() });
        chosen.forEach((copy, at) => {
          mesh.getMatrixAt(copy, place);
          mark.setMatrixAt(at, place);
        });
        group.add(mark);
      }
    },
    setColour(next: string) {
      tint.color.set(next);
    },
    dispose() {
      clear();
      tint.dispose();
    },
  };
}
