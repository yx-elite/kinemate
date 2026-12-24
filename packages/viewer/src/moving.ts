import { Box3, type InstancedMesh, Matrix4, type Mesh, type Object3D, Vector3 } from "three";
import type { DrawnBox } from "@kinemate/schema";
import type { PartIndex, Piece } from "./part-index.ts";

/** A group's parts and its move, in the drawing's frame. */
export type GroupMove = { paths: readonly string[]; pose: Matrix4 };

/**
 * Moves the parts of the moving groups, and puts them back, without building the model again. A
 * mesh drawn once gets a new place; a copy of a mesh drawn many times gets a new place among its
 * copies. Each move is from where the part was drawn, kept the first time it moves, so moves never
 * add up. A hidden copy is left where hiding keeps it.
 */
export function createMoving() {
  /** Where each moved mesh stood in its parent, as drawn. */
  const meshes = new Map<Mesh, Matrix4>();
  /** Where each moved copy stood in its mesh, as drawn. */
  const copies = new Map<InstancedMesh, Map<number, Matrix4>>();
  /** Where a mesh's parent, or a mesh drawn many times, sits in the model's frame, and the way back. Neither ever moves, so it is worked out once. */
  const frames = new Map<Object3D, { frame: Matrix4; back: Matrix4 }>();
  const place = new Matrix4();

  const frameOf = (object: Object3D, model: Object3D) => {
    let known = frames.get(object);
    if (!known) {
      const frame = new Matrix4();
      for (let at = object; at !== model && at.parent; at = at.parent) frame.premultiply(at.matrix);
      frames.set(object, (known = { frame, back: frame.clone().invert() }));
    }
    return known;
  };

  /**
   * Puts a mesh in `local`. The mesh keeps it as it is, and tells its own place in the world at
   * once: three.js would work out the place of every part of the machine again.
   */
  const placeMesh = (mesh: Mesh, local: Matrix4) => {
    mesh.matrixAutoUpdate = false;
    mesh.matrix.copy(local);
    mesh.matrixWorldNeedsUpdate = true;
    mesh.updateWorldMatrix(false, false);
  };

  const resetCopies = (mesh: InstancedMesh) => {
    mesh.instanceMatrix.needsUpdate = true;
    mesh.boundingSphere = null;
    mesh.boundingBox = null;
  };

  return {
    /**
     * Moves each group's parts by its pose, from where they were drawn, and puts every part that
     * moved before but has no pose now back where it was drawn. `hides` says which pieces hiding
     * keeps out of sight.
     */
    apply(model: Object3D, parts: PartIndex, moves: readonly GroupMove[], hides: (piece: Piece) => boolean) {
      model.updateWorldMatrix(true, false);
      model.updateMatrixWorld();
      const now = new Set<Piece["mesh"] | string>();
      const touched = new Set<InstancedMesh>();
      for (const { paths, pose } of moves) {
        for (const path of paths) {
          for (const piece of parts.piecesOf(path)) {
            if (hides(piece)) continue;
            const { mesh, copy } = piece;
            if (copy === undefined) {
              if (!meshes.has(mesh)) meshes.set(mesh, mesh.matrix.clone());
              now.add(mesh);
              // The mesh's own place, moved in the model's frame: into the model, moved, and back into its parent.
              const { frame, back } = frameOf(mesh.parent!, model);
              placeMesh(mesh, place.copy(back).multiply(pose).multiply(frame).multiply(meshes.get(mesh)!));
              continue;
            }
            const instanced = mesh as InstancedMesh;
            let drawn = copies.get(instanced);
            if (!drawn) copies.set(instanced, (drawn = new Map()));
            if (!drawn.has(copy)) drawn.set(copy, instanced.getMatrixAt(copy, new Matrix4()));
            now.add(`${instanced.uuid}:${copy}`);
            const { frame, back } = frameOf(instanced, model);
            instanced.setMatrixAt(copy, place.copy(back).multiply(pose).multiply(frame).multiply(drawn.get(copy)!));
            touched.add(instanced);
          }
        }
      }
      for (const [mesh, drawn] of meshes) {
        if (now.has(mesh)) continue;
        placeMesh(mesh, drawn);
        meshes.delete(mesh);
      }
      for (const [mesh, drawn] of copies) {
        for (const [copy, own] of drawn) {
          // A hidden copy keeps its record: hiding brings it back where it stood, and the next move starts from the drawing again.
          if (now.has(`${mesh.uuid}:${copy}`) || hides({ mesh, copy })) continue;
          mesh.setMatrixAt(copy, own);
          drawn.delete(copy);
          touched.add(mesh);
        }
        if (drawn.size === 0) copies.delete(mesh);
      }
      for (const mesh of touched) resetCopies(mesh);
    },
    /** Where `piece` was drawn, in its parent's frame, or in its mesh's for a copy. Undefined for one that never moved. */
    drawnAt: ({ mesh, copy }: Piece) => (copy === undefined ? meshes.get(mesh) : copies.get(mesh as InstancedMesh)?.get(copy)),
    /** Whether any part stands away from where it was drawn. */
    get moved() {
      return meshes.size > 0 || copies.size > 0;
    },
    /** Forgets the model, which has left the stage, without moving anything back. */
    forget() {
      meshes.clear();
      copies.clear();
      frames.clear();
    },
  };
}

/**
 * The box around the parts at `paths`, in mm in the drawing's frame, or undefined when none draw. `drawnAt`
 * gives the place of a piece that stands elsewhere now, in its parent's frame, or in its mesh's for a copy.
 */
export function boxOf(model: Object3D, parts: PartIndex, paths: readonly string[], drawnAt: (piece: Piece) => Matrix4 | undefined = () => undefined): DrawnBox | undefined {
  const pieces = paths.flatMap((path) => parts.piecesOf(path));
  // A big machine has thousands of places to bring up to date: not for nothing.
  if (pieces.length === 0) return undefined;
  model.updateWorldMatrix(true, true);
  const toModel = new Matrix4().copy(model.matrixWorld).invert();
  const box = new Box3();
  const own = new Box3();
  const placed = new Matrix4();
  for (const piece of pieces) {
    const { mesh, copy } = piece;
    const drawn = drawnAt(piece);
    mesh.geometry.boundingBox ?? mesh.geometry.computeBoundingBox();
    if (copy === undefined && drawn) placed.copy(toModel).multiply(mesh.parent!.matrixWorld).multiply(drawn);
    else placed.copy(toModel).multiply(mesh.matrixWorld);
    if (copy !== undefined) placed.multiply(drawn ?? (mesh as InstancedMesh).getMatrixAt(copy, new Matrix4()));
    box.union(own.copy(mesh.geometry.boundingBox!).applyMatrix4(placed));
  }
  if (box.isEmpty()) return undefined;
  const mm = (corner: Vector3): [number, number, number] => [corner.x * 1000, corner.y * 1000, corner.z * 1000];
  return [mm(box.min), mm(box.max)];
}

/** The middle of a box, in mm. */
export const middleOfBox = ([low, high]: DrawnBox) => new Vector3((low[0] + high[0]) / 2, (low[1] + high[1]) / 2, (low[2] + high[2]) / 2);

/**
 * Spares three.js the work of placing every part of `model` in the world again for each picture. The parts that
 * move are placed as they move (`createMoving`), and the others only move with the whole model, such as when
 * another side of it goes up.
 */
export function placeOnce(model: Object3D) {
  model.updateMatrixWorld(true);
  /** Where the model stood when its parts were last placed. */
  const placed = model.matrixWorld.clone();
  model.updateMatrixWorld = () => {
    model.updateWorldMatrix(false, false);
    if (placed.equals(model.matrixWorld)) return;
    placed.copy(model.matrixWorld);
    for (const part of model.children) part.updateMatrixWorld(true);
  };
}

export type Moving = ReturnType<typeof createMoving>;
