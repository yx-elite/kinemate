import type { Finish, MaterialChoice, Materials } from "@kinemate/schema";
import { type BufferGeometry, type Color, DoubleSide, Group, InstancedMesh, Mesh, MeshStandardMaterial, type Object3D, type Plane, type Side, Vector3 } from "three";
import { castsShadow, DRAWINGS, dress, prepareBeam } from "./finish-shaders.ts";
import { chosenLook, type Look, lookOf, PLAIN } from "./materials.ts";
import type { PartIndex } from "./part-index.ts";

/**
 * One CAD colour the machine uses, as #rrggbb: how many parts have it, the paths of those parts, and
 * the finish and colour Kinemate draws it in when nobody chose.
 */
export type UsedMaterial = { colour: string; parts: number; paths: string[]; auto: Finish; autoColour: string };

/** The CAD colours of the machine, the most used first, and those of each selected part or sub-assembly, by its path. */
export type FoundMaterials = { used: UsedMaterial[]; selected: ReadonlyMap<string, readonly string[]> };

/** A material as the model file gave it: its colour, how much of what is behind it it hides, and the side it is drawn on. */
type Cad = { colour: Color; opacity: number; side: Side };

/** A CAD colour as a key: #rrggbb in small letters, as the screen shows it. */
const keyOf = (colour: Color) => `#${colour.getHexString()}`;

/**
 * Draws each part in its material: the one someone chose for the part, else the one chosen for its
 * CAD colour, else the one its CAD colour stands for (`lookOf`). Parts share materials, one per
 * colour, so a colour's choice changes one material. A part with a choice of its own gets its own
 * copy, and gives it back when the choice goes. Every copy of a part shows its choice, wherever
 * it sits, because the copies share one shape. The plain picture keeps every finish matt: with no
 * room to reflect, metal would show black. A part of glass or light casts no shadow. While the
 * machine is cut (`clip`), every material is clipped by the cut and drawn on both sides, so the
 * inside of what is cut shows in the cut's colour (`finish-shaders.ts`).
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
  /** The planes every material is clipped by while the machine is cut, else null. */
  let clipping: Plane[] | null = null;
  /** Draws `material` in `finish`, on the CAD file's `side`, or on both sides while clipped by `planes`. */
  const dressIn = (material: MeshStandardMaterial, finish: Finish, side: Side, planes = clipping) => {
    material.clippingPlanes = planes;
    material.clipShadows = planes !== null;
    dress(material, finish, planes ? DoubleSide : side, plain);
    drawn.set(material, finish);
  };
  const cadOf = (material: MeshStandardMaterial) => {
    let found = cad.get(material);
    if (!found) cad.set(material, (found = { colour: material.color.clone(), opacity: material.transparent ? material.opacity : 1, side: material.side }));
    return found;
  };
  /** The material a mesh is drawn in when nobody chose for its part. */
  const sharedOf = (mesh: Mesh) => shared.get(mesh) ?? (mesh.material instanceof MeshStandardMaterial ? mesh.material : undefined);
  /**
   * Each material of `model` drawn in a finish, with the finish, the CAD file's side and a mesh drawn
   * in it: once for its plain meshes and once for its shared ones, which need a shader of their own.
   */
  const eachDrawn = (model: Object3D, use: (material: MeshStandardMaterial, finish: Finish, side: Side, mesh: Mesh) => void) => {
    const done = new Set<string>();
    model.traverse((mesh) => {
      if (!(mesh instanceof Mesh) || !(mesh.material instanceof MeshStandardMaterial)) return;
      const kind = `${mesh.material.uuid}|${mesh instanceof InstancedMesh}`;
      if (done.has(kind)) return;
      done.add(kind);
      const finish = drawn.get(mesh.material);
      const own = sharedOf(mesh);
      if (finish && own) use(mesh.material, finish, cadOf(own).side, mesh);
    });
  };
  /** How a part of CAD material `from` is drawn when nobody chose. */
  const autoOf = (from: Cad) => lookOf(from.colour, from.opacity);
  const draw = (material: MeshStandardMaterial, look: Look, from: Cad) => {
    if (look.colour) material.color.set(look.colour);
    else material.color.copy(from.colour);
    material.metalness = plain ? PLAIN.metal : look.metal;
    material.roughness = plain ? PLAIN.rough : look.rough;
    dressIn(material, look.finish, from.side);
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

  /** Gives `mesh` its shared material back, and frees its own copy. */
  const giveBack = (mesh: Mesh) => {
    const own = shared.get(mesh);
    if (!own) return;
    (mesh.material as MeshStandardMaterial).dispose();
    mesh.material = own;
    shared.delete(mesh);
  };

  /** Gives each mesh of `model` its shared material and its shadow back, and frees the copies. */
  function restore(model: Object3D) {
    model.traverse((mesh) => {
      if (!(mesh instanceof Mesh)) return;
      const casts = shadows.get(mesh);
      if (casts !== undefined) mesh.castShadow = casts;
      giveBack(mesh);
    });
  }

  return {
    restore,
    /** Clips every material of `model` by `planes`, or by none for null. A material drawn later, of any model, is clipped the same. */
    clip(model: Object3D | null, planes: Plane[] | null) {
      clipping = planes;
      if (model) eachDrawn(model, (material, finish, side) => dressIn(material, finish, side, planes));
    },
    /**
     * Stand-ins for every material of `model` as a cut by `planes` draws it, each on a mesh of the
     * same kind and shape: for the graphics chip to build the cut's shaders before a cut needs them.
     * A shader stays built while a material uses it, so keep them until `dispose`.
     */
    clippedStandIns(model: Object3D, planes: Plane[]) {
      const group = new Group();
      const made: MeshStandardMaterial[] = [];
      eachDrawn(model, (material, finish, side, mesh) => {
        const twin = material.clone();
        dressIn(twin, finish, side, planes);
        made.push(twin);
        const like = mesh instanceof InstancedMesh ? Object.assign(new InstancedMesh(mesh.geometry, twin, 1), { instanceColor: mesh.instanceColor }) : new Mesh(mesh.geometry, twin);
        group.add(like);
      });
      return { group, dispose: () => made.forEach((twin) => twin.dispose()) };
    },
    /** Draws every part of `model` in its material. `parts` is the model's index. */
    apply(model: Object3D, parts: PartIndex, materials: Materials) {
      const all = new Set<MeshStandardMaterial>();
      model.traverse((mesh) => {
        const material = mesh instanceof Mesh && sharedOf(mesh);
        if (material) all.add(material);
      });
      for (const material of all) {
        const from = cadOf(material);
        const choice = materials.byColour?.[keyOf(from.colour)];
        draw(material, choice ? chosenLook(choice) : autoOf(from), from);
      }
      const choices = choicesIn(parts, materials);
      model.traverse((mesh) => {
        if (!(mesh instanceof Mesh)) return;
        const choice = choices.get(mesh.geometry);
        const own = sharedOf(mesh);
        if (!choice || !own) giveBack(mesh);
        else {
          // A copy from the last time is drawn again, not made anew: freeing it would free its
          // shaders too, which the graphics chip would then have to build again.
          if (!shared.has(mesh)) {
            shared.set(mesh, own);
            mesh.material = own.clone();
          }
          draw(mesh.material as MeshStandardMaterial, chosenLook(choice), cadOf(own));
        }
        shine(mesh);
      });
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
          return { colour, parts: paths.size + loose, paths: [...paths], auto: auto.finish, autoColour: auto.colour ?? colour };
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

/** The choices made for parts, by the shape they are of. They go to a shape, not a mesh: a mirrored copy is drawn on its own, with the same shape. */
function choicesIn(parts: PartIndex, { byPart = {} }: Materials): Map<BufferGeometry, MaterialChoice> {
  const choices = new Map<BufferGeometry, MaterialChoice>();
  for (const [path, choice] of inDrawingOrder(byPart, parts)) for (const { mesh } of parts.piecesOf(path)) choices.set(mesh.geometry, choice);
  return choices;
}

/** The meshes of a model as its file gave it that you see through in `materials`: glass and light, chosen or by their CAD colour. */
export function seeThroughIn(model: Object3D, parts: PartIndex, materials: Materials): Set<Mesh> {
  const choices = choicesIn(parts, materials);
  const found = new Set<Mesh>();
  model.traverse((mesh) => {
    if (!(mesh instanceof Mesh) || !(mesh.material instanceof MeshStandardMaterial)) return;
    const { color, transparent, opacity } = mesh.material;
    const choice = choices.get(mesh.geometry) ?? materials.byColour?.[keyOf(color)];
    if (!castsShadow(choice ? choice.finish : lookOf(color, transparent ? opacity : 1).finish)) found.add(mesh);
  });
  return found;
}

/**
 * The part choices in the order they are drawn. Copies of one part share one shape, so the last
 * choice that reaches a shape decides it: sub-assemblies first, the outer ones before the inner,
 * then the parts, in the order they were chosen. So a part's own choice wins over any
 * sub-assembly's, and of two copies that each have a choice, the one chosen last shows.
 */
function inDrawingOrder(byPart: Record<string, MaterialChoice>, parts: PartIndex): [string, MaterialChoice][] {
  const rules = Object.entries(byPart);
  const depth = (path: string) => path.split("/").length;
  const assemblies = rules.filter(([path]) => !parts.isPart(path)).sort(([a], [b]) => depth(a) - depth(b));
  return [...assemblies, ...rules.filter(([path]) => parts.isPart(path))];
}
