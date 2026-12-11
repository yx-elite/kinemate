import type { Finish, Materials } from "@kinemate/schema";
import { type Color, InstancedMesh, Mesh, MeshStandardMaterial, type Object3D, type Side, Vector3 } from "three";
import { castsShadow, DRAWINGS, dress, prepareBeam } from "./finish-shaders.ts";
import { chosenLook, type Look, lookOf, PLAIN } from "./materials.ts";
import type { PartIndex } from "./part-index.ts";

/**
 * One CAD colour the machine uses, as #rrggbb: how many parts have it, and the finish and colour
 * Kinemate draws it in when nobody chose.
 */
export type UsedMaterial = { colour: string; parts: number; auto: Finish; autoColour: string };

/** The CAD colours of the machine, the most used first, and the CAD colours of the selected part. */
export type FoundMaterials = { used: UsedMaterial[]; selected: string[] };

/** A material as the model file gave it: its colour, how much of what is behind it it hides, and the side it is drawn on. */
type Cad = { colour: Color; opacity: number; side: Side };

/** A CAD colour as a key: #rrggbb in small letters, as the screen shows it. */
const keyOf = (colour: Color) => `#${colour.getHexString()}`;

/**
 * Draws each part in its material: the one someone chose for the part, else the one chosen for its
 * CAD colour, else the one its CAD colour stands for (`lookOf`). Parts share materials, one per
 * colour, so a colour's choice changes one material. A part with a choice of its own gets its own
 * copy, and gives it back when the choice goes. The plain picture keeps every finish matt: with no
 * room to reflect, metal would show black. A part of glass or light casts no shadow.
 */
export function createPartMaterials(plain: boolean) {
  /** Each shared material as the model file gave it, before it was first drawn otherwise. */
  const cad = new WeakMap<MeshStandardMaterial, Cad>();
  /** The shared material a mesh gave up for its own copy. */
  const shared = new WeakMap<Mesh, MeshStandardMaterial>();
  /** Whether each mesh cast a shadow as it came. */
  const shadows = new WeakMap<Mesh, boolean>();
  /** The finish each material is drawn in now. */
  const drawn = new WeakMap<MeshStandardMaterial, Finish>();
  const cadOf = (material: MeshStandardMaterial) => {
    let found = cad.get(material);
    if (!found) cad.set(material, (found = { colour: material.color.clone(), opacity: material.transparent ? material.opacity : 1, side: material.side }));
    return found;
  };
  /** The material a mesh is drawn in when nobody chose for its part. */
  const sharedOf = (mesh: Mesh) => shared.get(mesh) ?? (mesh.material instanceof MeshStandardMaterial ? mesh.material : undefined);
  /** How a part of CAD material `from` is drawn when nobody chose. */
  const autoOf = (from: Cad) => lookOf(from.colour, from.opacity);
  const draw = (material: MeshStandardMaterial, look: Look, from: Cad) => {
    if (look.colour) material.color.set(look.colour);
    else material.color.copy(from.colour);
    material.metalness = plain ? PLAIN.metal : look.metal;
    material.roughness = plain ? PLAIN.rough : look.rough;
    dress(material, look.finish, from.side, plain);
    drawn.set(material, look.finish);
  };
  const scale = new Vector3();
  /** Sets whether `mesh` casts a shadow, by the finish it is drawn in, and readies a beam's fade. */
  const shine = (mesh: Mesh) => {
    if (!shadows.has(mesh)) shadows.set(mesh, mesh.castShadow);
    const finish = mesh.material instanceof MeshStandardMaterial ? drawn.get(mesh.material) : undefined;
    mesh.castShadow = shadows.get(mesh)! && (finish === undefined || castsShadow(finish));
    if (finish && DRAWINGS[finish] === "beam" && !plain) {
      mesh.updateWorldMatrix(true, false);
      prepareBeam(mesh.geometry, scale.setFromMatrixScale(mesh.matrixWorld));
    }
  };

  /** Gives each mesh of `model` its shared material and its shadow back, and frees the copies. */
  function restore(model: Object3D) {
    model.traverse((mesh) => {
      if (!(mesh instanceof Mesh)) return;
      const casts = shadows.get(mesh);
      if (casts !== undefined) mesh.castShadow = casts;
      const own = shared.get(mesh);
      if (!own) return;
      (mesh.material as MeshStandardMaterial).dispose();
      mesh.material = own;
      shared.delete(mesh);
    });
  }

  return {
    restore,
    /** Draws every part of `model` in its material. `parts` is the model's index. */
    apply(model: Object3D, parts: PartIndex, materials: Materials) {
      restore(model);
      const all = new Set<MeshStandardMaterial>();
      model.traverse((mesh) => mesh instanceof Mesh && mesh.material instanceof MeshStandardMaterial && all.add(mesh.material));
      for (const material of all) {
        const from = cadOf(material);
        const choice = materials.byColour?.[keyOf(from.colour)];
        draw(material, choice ? chosenLook(choice) : autoOf(from), from);
      }
      // A sub-assembly's choice first, then the choices of parts inside it, which win.
      const rules = Object.entries(materials.byPart ?? {}).sort(([a], [b]) => a.length - b.length);
      for (const [path, choice] of rules) {
        for (const { mesh } of parts.piecesOf(path)) {
          const own = sharedOf(mesh);
          if (!own) continue;
          if (!shared.has(mesh)) {
            shared.set(mesh, own);
            mesh.material = own.clone();
          }
          draw(mesh.material as MeshStandardMaterial, chosenLook(choice), cadOf(own));
        }
      }
      model.traverse((mesh) => mesh instanceof Mesh && shine(mesh));
    },
    /** The CAD colours `model` uses, the most used first. A part drawn many times counts once per copy. */
    used(model: Object3D, parts: PartIndex): UsedMaterial[] {
      const found = new Map<string, { paths: Set<string>; loose: number; from: Cad }>();
      model.traverse((mesh) => {
        const material = mesh instanceof Mesh && sharedOf(mesh);
        if (!material) return;
        const from = cadOf(material);
        const key = keyOf(from.colour);
        let entry = found.get(key);
        if (!entry) found.set(key, (entry = { paths: new Set(), loose: 0, from }));
        const copies = mesh instanceof InstancedMesh ? mesh.count : 1;
        for (let copy = 0; copy < copies; copy++) {
          const path = parts.pathOf({ mesh: mesh as Mesh, copy: mesh instanceof InstancedMesh ? copy : undefined });
          if (path) entry.paths.add(path);
          else entry.loose++;
        }
      });
      return [...found]
        .map(([colour, { paths, loose, from }]) => {
          const auto = autoOf(from);
          return { colour, parts: paths.size + loose, auto: auto.finish, autoColour: auto.colour ?? colour };
        })
        .sort((a, b) => b.parts - a.parts || a.colour.localeCompare(b.colour));
    },
    /** The CAD colours of the part at `path`, or of every part under it. */
    coloursOf(parts: PartIndex, path: string): string[] {
      const colours = new Set<string>();
      for (const { mesh } of parts.piecesOf(path)) {
        const material = sharedOf(mesh);
        if (material) colours.add(keyOf(cadOf(material).colour));
      }
      return [...colours];
    },
  };
}
