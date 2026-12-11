import { type InstancedMesh, Matrix4, type Mesh, Vector3 } from "three";
import type { PartIndex, Piece } from "./part-index.ts";

/**
 * Hides parts of a model by path, and never builds the model again. A mesh drawn once is switched
 * off. A copy of a mesh drawn many times shrinks to a point where it stands, so its mesh still draws
 * the other copies in one draw; its own place is kept to bring it back. A hidden piece casts no
 * shadow. Picking, framing and the selection mark ask `hides` and skip it.
 */
export function createHiding() {
  /** The meshes drawn once that are switched off. */
  const off = new Set<Mesh>();
  /** The own place of each hidden copy, by its mesh. */
  const kept = new Map<InstancedMesh, Map<number, Matrix4>>();
  const place = new Matrix4();
  const at = new Vector3();
  /** Tells three.js a mesh's copies moved: it sends them to the graphics chip again and measures them again. */
  const moved = (mesh: InstancedMesh) => {
    mesh.instanceMatrix.needsUpdate = true;
    mesh.boundingSphere = null;
    mesh.boundingBox = null;
  };
  /** Shows every hidden piece again. */
  const showAll = () => {
    for (const mesh of off) mesh.visible = true;
    for (const [mesh, copies] of kept) {
      for (const [copy, own] of copies) mesh.setMatrixAt(copy, own);
      moved(mesh);
    }
    off.clear();
    kept.clear();
  };
  return {
    /**
     * Hides the parts at `paths`, and the parts inside a sub-assembly among them, in the model
     * `parts` indexes. Every other part shows. Gives how many pieces are hidden.
     */
    apply(parts: PartIndex, paths: readonly string[]): number {
      showAll();
      let count = 0;
      for (const path of paths) {
        for (const { mesh, copy } of parts.piecesOf(path)) {
          if (copy === undefined) {
            if (!off.has(mesh)) count++;
            off.add(mesh);
            mesh.visible = false;
            continue;
          }
          const instanced = mesh as InstancedMesh;
          let copies = kept.get(instanced);
          if (!copies) kept.set(instanced, (copies = new Map()));
          if (copies.has(copy)) continue;
          count++;
          instanced.getMatrixAt(copy, place);
          copies.set(copy, place.clone());
          at.setFromMatrixPosition(place);
          instanced.setMatrixAt(copy, place.makeScale(0, 0, 0).setPosition(at));
        }
      }
      for (const mesh of kept.keys()) moved(mesh);
      return count;
    },
    /** Whether `piece` is hidden. */
    hides({ mesh, copy }: Piece): boolean {
      return off.has(mesh) || (copy !== undefined && kept.get(mesh as InstancedMesh)?.has(copy) === true);
    },
    /** Where copy `copy` of `mesh` stands, hidden or not, written to `target`. */
    placeOf(mesh: InstancedMesh, copy: number, target: Matrix4): Matrix4 {
      const own = kept.get(mesh)?.get(copy);
      return own ? target.copy(own) : mesh.getMatrixAt(copy, target);
    },
    /** Forgets the model it hid parts of, which has left the stage, without showing them again. */
    forget() {
      off.clear();
      kept.clear();
    },
  };
}

export type Hiding = ReturnType<typeof createHiding>;
