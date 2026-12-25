import { BufferAttribute, BufferGeometry, Group, type Material, Matrix4, Mesh, MeshBasicMaterial, type Side } from "three";
import { placesOf, type Standing } from "./far-shapes.ts";
import type { PartIndex } from "./part-index.ts";

/** The layer only the sun sees: what is on it casts a shadow, and shows in no picture. */
export const SUN_ONLY = 1;
/** The name of the shade of everything that stands still. */
const STILL = "";
/** Where a group with no pose stands: where the drawing shows it, in full. */
const HOME = { matrix: new Matrix4(), shown: 1 };

/** One copy of a shape in the model's frame, as drawn. */
type Copy = { shape: BufferGeometry; frame: Matrix4 };
/** What one shade casts: the copies that move with `holder` and show the same side of their faces, as that side says which faces cast. */
type Cast = { holder: string; side: Side; copies: Copy[] };

/** Whether one shade can cast the shadow of `mesh` with others. */
const fits = (mesh: Mesh) => mesh.castShadow && !Array.isArray(mesh.material) && mesh.geometry.getIndex() !== null;

/** The copies as one shape. Hands the page back after each. */
function* joined(copies: readonly Copy[]): Generator<void, BufferGeometry> {
  const total = (count: (shape: BufferGeometry) => number) => copies.reduce((sum, { shape }) => sum + count(shape), 0);
  const places = new Float32Array(total((shape) => shape.getAttribute("position").count) * 3);
  const index = new Uint32Array(total((shape) => shape.getIndex()!.count));
  const read = new Map<BufferGeometry, Float32Array>();
  let corner = 0;
  let at = 0;
  for (const { shape, frame } of copies) {
    const own = read.get(shape) ?? placesOf(shape);
    read.set(shape, own);
    const [a, b, c, , d, e, f, , g, h, i, , x, y, z] = frame.elements;
    for (let from = 0, to = corner * 3; from < own.length; from += 3, to += 3) {
      const px = own[from];
      const py = own[from + 1];
      const pz = own[from + 2];
      places[to] = a * px + d * py + g * pz + x;
      places[to + 1] = b * px + e * py + h * pz + y;
      places[to + 2] = c * px + f * py + i * pz + z;
    }
    const { array: corners, count } = shape.getIndex()!;
    for (let next = 0; next < count; next++) index[at++] = corners[next] + corner;
    corner += own.length / 3;
    yield;
  }
  return new BufferGeometry().setAttribute("position", new BufferAttribute(places, 3)).setIndex(new BufferAttribute(index, 1));
}

/**
 * Casts the machine's shadow from a few shapes while a cycle plays: one for everything that stands still, and one
 * for each group that moves, which moves as one (two where some faces show from both sides). The shadow is drawn again in every picture then, and part by part
 * it would take as many draws as the picture itself. The parts cast no shadow of their own meanwhile.
 */
export function createShades() {
  const group = new Group();
  const materials = new Map<Side, MeshBasicMaterial>();
  const materialOf = (side: Side) => materials.get(side) ?? materials.set(side, new MeshBasicMaterial({ side })).get(side)!;
  let shades: { holder: string; shade: Mesh }[] = [];
  let replaced: Mesh[] = [];

  /** Lets each part cast its own shadow again. */
  const forget = () => {
    for (const mesh of replaced) mesh.castShadow = true;
    replaced = [];
    for (const { shade } of shades) shade.geometry.dispose();
    shades = [];
    group.clear();
  };

  return {
    /** Add this beside the model, in the same frame. */
    group,
    forget,
    /**
     * Makes the shades of the parts in `standing`, as they were drawn, a copy at a time: nothing changes until the
     * last step. `groups` are the paths of the parts of each moving group, `hidden` the parts that cast none, and
     * `shapeOf` gives the shape a mesh casts. Leave it half made when any of them changes.
     */
    *make(standing: Standing, parts: PartIndex, groups: ReadonlyMap<string, readonly string[]>, hidden: readonly string[], shapeOf: (mesh: Mesh) => BufferGeometry): Generator<void> {
      forget();
      /** The group each copy moves with, and null for one that casts no shadow. */
      const holders = new Map<Mesh, Map<number, string | null>>();
      const hold = (paths: readonly string[], holder: string | null) => {
        for (const { mesh, copy = 0 } of paths.flatMap((path) => parts.piecesOf(path))) holders.set(mesh, (holders.get(mesh) ?? new Map()).set(copy, holder));
      };
      for (const [id, paths] of groups) hold(paths, id);
      hold(hidden, null);
      const casts = new Map<string, Cast>();
      const meshes = [...standing.values()].filter(({ mesh }) => fits(mesh));
      for (const { mesh, frame, places } of meshes) {
        const shape = shapeOf(mesh);
        const held = holders.get(mesh);
        const { side } = mesh.material as Material;
        for (let copy = 0; copy < (places ? places.length / 16 : 1); copy++) {
          const holder = held?.get(copy) ?? (held?.has(copy) ? null : STILL);
          if (holder === null) continue;
          const own = places ? new Matrix4().fromArray(places, copy * 16).premultiply(frame) : frame;
          const key = `${side} ${holder}`;
          const cast = casts.get(key) ?? casts.set(key, { holder, side, copies: [] }).get(key)!;
          cast.copies.push({ shape, frame: own });
        }
      }
      yield;
      const made: typeof shades = [];
      for (const { holder, side, copies } of casts.values()) {
        const shade = Object.assign(new Mesh(yield* joined(copies), materialOf(side)), { castShadow: true, frustumCulled: false, matrixAutoUpdate: false });
        shade.layers.set(SUN_ONLY);
        made.push({ holder, shade });
      }
      shades = made;
      for (const { shade } of made) group.add(shade);
      replaced = meshes.map(({ mesh }) => mesh);
      for (const mesh of replaced) mesh.castShadow = false;
    },
    /** Runs `run` with each part casting a shadow of its own again: for a picture that leaves out other parts than the shades do. */
    aside<T>(run: () => T): T {
      const own = (casts: boolean) => {
        for (const mesh of replaced) mesh.castShadow = casts;
        group.visible = !casts;
      };
      own(true);
      try {
        return run();
      } finally {
        own(false);
      }
    },
    /** Stands each group's shade where `poses` has the group, or where it was drawn without a pose. One that fades has a shadow of its own then, and its shade casts none. */
    place(poses: ReadonlyMap<string, { matrix: Matrix4; shown: number }>) {
      for (const { holder, shade } of shades) {
        const pose = poses.get(holder) ?? HOME;
        shade.visible = pose.shown === 1;
        shade.matrix.copy(pose.matrix);
        shade.matrixWorldNeedsUpdate = true;
      }
    },
    dispose() {
      forget();
      for (const material of materials.values()) material.dispose();
    },
  };
}
