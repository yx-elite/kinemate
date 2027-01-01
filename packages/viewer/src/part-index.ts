import { Box3, InstancedMesh, Matrix4, Mesh, type Object3D, Vector3 } from "three";

/** One drawn piece of a part: a mesh, or one copy of a mesh that is drawn many times. */
export type Piece = { mesh: Mesh; copy?: number };

/** The box of a mesh's own shape, in its own frame. It is the shape's: never change it. */
export function shapeBox({ geometry }: Mesh): Box3 {
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  return geometry.boundingBox!;
}

/** Where a piece stands in the scene, written into `into`. Its model's places must be up to date. */
export function standsAt({ mesh, copy }: Piece, into = new Matrix4()): Matrix4 {
  // A copy carries its own place and scale, on top of its mesh's.
  if (copy !== undefined && mesh instanceof InstancedMesh) return mesh.getMatrixAt(copy, into).premultiply(mesh.matrixWorld);
  return into.copy(mesh.matrixWorld);
}

/** The eight corners of a box. */
export function cornersOfBox({ min, max }: Box3): Vector3[] {
  const corners: Vector3[] = [];
  for (const x of [min.x, max.x]) for (const y of [min.y, max.y]) for (const z of [min.z, max.z]) corners.push(new Vector3(x, y, z));
  return corners;
}

/** One text for one piece, to find it in a set. */
export const pieceKey = ({ mesh, copy }: Piece) => `${mesh.id}:${copy ?? -1}`;

/**
 * Which drawn pieces belong to which part of the tree, both ways. A part's path is the one the
 * parts tree gives it, such as `Line/Conveyor:1/Leg 870:3`. The model file carries it: a node
 * drawn once has `extras.part`, and a node drawn many times lists one path per copy in
 * `extras.paths`. The far and the full model have the same paths.
 */
export type PartIndex = {
  /** The pieces of the part at `path`, or of every part under it when it is a sub-assembly. The list is shared: never change it. */
  piecesOf(path: string): Piece[];
  /** The path of the part a piece belongs to, if the model names one. */
  pathOf(piece: Piece): string | undefined;
  /** Whether `path` is a part with pieces of its own, not a sub-assembly. */
  isPart(path: string): boolean;
  /**
   * How big each part is: the longest side of its own box, in metres, wherever it stands and
   * however it is turned. Worked out once, the first time it is asked for: ask before anything
   * hides, because a hidden copy is drawn shrunk to a point.
   */
  sizes(): ReadonlyMap<string, number>;
};

/** The meshes that draw `object`: itself, or the meshes under it when it has several materials. */
function meshesOf(object: Object3D): Mesh[] {
  const meshes: Mesh[] = [];
  object.traverse((child) => {
    if (child instanceof Mesh) meshes.push(child);
  });
  return meshes;
}

/** Reads the paths out of `model`, once. */
export function indexParts(model: Object3D): PartIndex {
  const pieces = new Map<string, Piece[]>();
  /** For a mesh drawn once, its path; for one drawn many times, the path of each copy. */
  const paths = new Map<Mesh, string | string[]>();
  const add = (path: string, piece: Piece) => {
    const list = pieces.get(path);
    if (list) list.push(piece);
    else pieces.set(path, [piece]);
  };
  model.traverse((object) => {
    const { part, paths: copies } = object.userData as { part?: unknown; paths?: unknown };
    if (typeof part === "string") {
      for (const mesh of meshesOf(object)) {
        paths.set(mesh, part);
        add(part, { mesh });
      }
    } else if (Array.isArray(copies)) {
      const [only] = copies as unknown[];
      for (const mesh of meshesOf(object)) {
        if (mesh instanceof InstancedMesh) {
          paths.set(mesh, copies as string[]);
          copies.forEach((path, copy) => typeof path === "string" && add(path, { mesh, copy }));
        } else if (typeof only === "string") {
          // A part the machine has once is an ordinary mesh, with a list of one path.
          paths.set(mesh, only);
          add(only, { mesh });
        }
      }
    }
  });
  let sizes: Map<string, number> | undefined;
  /**
   * The pieces of each sub-assembly asked for, found once: a cycle asks for its moving
   * sub-assemblies on every frame, and finding them looks through every part of the machine.
   */
  const inside = new Map<string, Piece[]>();
  return {
    sizes() {
      if (sizes) return sizes;
      model.updateMatrixWorld(true);
      const scale = new Vector3();
      const box = new Box3();
      const own = new Box3();
      const placed = new Matrix4();
      sizes = new Map();
      for (const [path, list] of pieces) {
        box.makeEmpty();
        // The pieces of one part share its own frame, so their boxes add up to the part's.
        for (const piece of list) {
          scale.setFromMatrixScale(standsAt(piece, placed));
          own.copy(shapeBox(piece.mesh));
          own.min.multiply(scale);
          own.max.multiply(scale);
          box.union(own);
        }
        const side = box.getSize(scale);
        sizes.set(path, Math.max(side.x, side.y, side.z));
      }
      return sizes;
    },
    piecesOf(path) {
      const own = pieces.get(path) ?? inside.get(path);
      if (own) return own;
      const under = `${path}/`;
      const found: Piece[] = [];
      for (const [candidate, list] of pieces) if (candidate.startsWith(under)) found.push(...list);
      inside.set(path, found);
      return found;
    },
    isPart: (path) => pieces.has(path),
    pathOf({ mesh, copy }) {
      const found = paths.get(mesh);
      return typeof found === "string" ? found : found?.[copy ?? -1];
    },
  };
}
