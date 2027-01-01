import { stageCompare } from "@kinemate/design/tokens";
import type { Materials, PartChanges } from "@kinemate/schema";
import { Color, DoubleSide, FrontSide, GreaterDepth, Group, InstancedMesh, type Material, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, NotEqualStencilFunc, type Object3D, ReplaceStencilOp, SRGBColorSpace } from "three";
import { indexParts, type PartIndex, type Piece } from "./part-index.ts";
import { seeThroughIn } from "./part-materials.ts";

/** One of the two revisions in the view: the one the module is on, and the newer one. */
export type CompareSide = "before" | "after";
/** A thing of the compare, by the paths of its parts in each revision. */
export type ComparePlace = { old: readonly string[]; new: readonly string[] };

/** What happened to a part. One with none of these is the same in both files. */
export type CompareKind = keyof PartChanges;

/** The changes of one revision's parts, by path. */
export function changesOf(side: CompareSide, { moved, reshaped, added, removed }: PartChanges): Map<string, CompareKind> {
  const at = side === "before" ? 0 : 1;
  const kinds = new Map<string, CompareKind>();
  for (const pair of moved) kinds.set(pair[at], "moved");
  for (const pair of reshaped) kinds.set(pair[at], "reshaped");
  for (const path of side === "before" ? removed : added) kinds.set(path, side === "before" ? "removed" : "added");
  return kinds;
}

/** How much of its colour a change has while nothing is chosen, and while you look at another one: pale, so the one you choose stands out. */
const PALE = { rest: 0.5, aside: 0.3 };

/**
 * The materials both revisions share: plain clay for what is the same, one that takes each copy's own
 * colour for what changed, and the pale ghost of an old part over the new machine. A ghost is drawn in
 * two goes: first only how near it is (`near`), then its colour, so a cabinet full of parts is one pale
 * cabinet and not two hundred on top of each other. Both stand a hair behind what is really there.
 * What is glass on the other pages is see-through here too (`pane`), or a closed guard would hide the machine.
 */
export function createClay(dark: boolean) {
  const clay = new MeshStandardMaterial({ roughness: 0.78, metalness: 0, side: DoubleSide });
  const paint = new MeshStandardMaterial({ roughness: 0.62, metalness: 0, side: DoubleSide });
  const behind = { transparent: true, polygonOffset: true, polygonOffsetFactor: 1 } as const;
  const near = new MeshBasicMaterial({ ...behind, colorWrite: false, polygonOffsetUnits: 8, side: FrontSide });
  const ghost = new MeshStandardMaterial({ ...behind, roughness: 0.8, metalness: 0, opacity: 0.4, depthWrite: false, polygonOffsetUnits: 4, side: FrontSide });
  // The chosen parts through all that stands in front of them, one flat layer: first where they show anyway, then the rest of them.
  const onTop = { transparent: true, depthWrite: false, stencilWrite: true, stencilRef: 1, stencilZPass: ReplaceStencilOp, side: DoubleSide } as const;
  const seen = new MeshBasicMaterial({ ...onTop, colorWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 });
  const hidden = new MeshBasicMaterial({ ...onTop, opacity: 0.4, depthFunc: GreaterDepth, stencilFunc: NotEqualStencilFunc });
  // The same for all that changed while nothing is chosen: only a hint of it.
  const faint = hidden.clone();
  faint.opacity = 0.2;
  const pane = new MeshStandardMaterial({ transparent: true, depthWrite: false, roughness: 0.3, metalness: 0, opacity: 0.08 });
  const panePaint = pane.clone();
  panePaint.opacity = 0.3;
  const paneGhost = pane.clone();
  paneGhost.opacity = 0.16;
  const all = [clay, paint, near, ghost, seen, hidden, faint, pane, panePaint, paneGhost];
  const setDark = (next: boolean) => [clay, pane].forEach(({ color }) => color.set(stageCompare.clay[next ? "dark" : "light"]));
  setDark(dark);
  return {
    clay,
    paint,
    near,
    ghost,
    seen,
    hidden,
    faint,
    pane,
    panePaint,
    paneGhost,
    setDark,
    dispose: () => all.forEach((material) => material.dispose()),
  };
}
export type Clay = ReturnType<typeof createClay>;

/** The parts of one revision on the stage: what is the same, what changed and, for the older one, the ghost of what changed. */
export type RevisionParts = {
  /** All of it. */
  group: Group;
  same: Group;
  changed: Group;
  /** How near the ghost is: see `createClay`. */
  near: Group;
  parts: PartIndex;
  /** Every shape that is drawn, to free later. */
  dispose(): void;
};

/** Order of drawing among what is see-through: the floor first, then how near the ghosts are, then their colour, what shows through it all, and the glass last. */
export const GHOST_ORDER = { near: 1, ghost: 2, seen: 3, hidden: 4, pane: 5 };
/** Whether `drawn`, a drawing of `takeApart`'s, is glass. */
export const isPane = ({ userData }: Object3D) => userData.pane === true;

/**
 * Takes the model of one revision apart by what changed (`kinds`): each mesh becomes one drawing for its
 * parts that are the same, and one for those that changed. `keepSame` is off for the older revision: what
 * is the same is drawn from the newer one, for both, so a big machine costs once. What is glass in
 * `looks`, the materials of the module's look, is drawn see-through.
 */
export function takeApart(model: Object3D, kinds: ReadonlyMap<string, CompareKind>, clay: Clay, keepSame: boolean, looks: Materials = {}): RevisionParts {
  model.updateMatrixWorld(true);
  const index = indexParts(model);
  const glass = seeThroughIn(model, index, looks);
  const [same, changed, near, all] = [new Group(), new Group(), new Group(), new Group()];
  const used = new Set<Mesh["geometry"]>();
  const spare = new Set<Mesh["geometry"]>();
  const place = new Matrix4();
  const materials = new Set<Material>();

  const draw = (mesh: Mesh, copies: readonly number[], paths: readonly string[], material: Material) => {
    const drawn = new InstancedMesh(mesh.geometry, material, copies.length);
    copies.forEach((copy, at) => drawn.setMatrixAt(at, mesh instanceof InstancedMesh ? (mesh.getMatrixAt(copy, place), place) : place.identity()));
    drawn.matrixAutoUpdate = false;
    drawn.matrix.copy(mesh.matrixWorld);
    const pane = glass.has(mesh);
    drawn.castShadow = drawn.receiveShadow = !pane;
    if (pane) drawn.renderOrder = GHOST_ORDER.pane;
    drawn.userData = { paths, pane };
    used.add(mesh.geometry);
    return drawn;
  };

  model.traverse((mesh) => {
    if (!(mesh instanceof Mesh)) return;
    for (const material of [mesh.material as Material | Material[]].flat()) materials.add(material);
    spare.add(mesh.geometry);
    const count = mesh instanceof InstancedMesh ? mesh.count : 1;
    const copies = Array.from({ length: count }, (_, copy) => ({ copy, path: index.pathOf({ mesh, copy: mesh instanceof InstancedMesh ? copy : undefined }) ?? "" }));
    const others = copies.filter(({ path }) => kinds.has(path));
    const rest = copies.filter(({ path }) => !kinds.has(path));
    const list = (of: typeof copies) => [of.map(({ copy }) => copy), of.map(({ path }) => path)] as const;
    if (rest.length > 0 && keepSame) same.add(draw(mesh, ...list(rest), glass.has(mesh) ? clay.pane : clay.clay));
    if (others.length === 0) return;
    const drawn = draw(mesh, ...list(others), glass.has(mesh) ? clay.panePaint : clay.paint);
    changed.add(drawn);
    // Glass hides no ghost behind it.
    if (keepSame || glass.has(mesh)) return;
    const nearness = draw(mesh, ...list(others), clay.near);
    nearness.castShadow = nearness.receiveShadow = false;
    nearness.renderOrder = GHOST_ORDER.near;
    near.add(nearness);
  });

  for (const material of materials) material.dispose();
  for (const shape of spare) if (!used.has(shape)) shape.dispose();
  all.add(same, changed);
  const parts = indexParts(all);
  // Not in the index: a ghost's nearness is no part of its own.
  all.add(near);
  return {
    group: all,
    same,
    changed,
    near,
    parts,
    dispose() {
      for (const drawn of [...same.children, ...changed.children, ...near.children]) (drawn as InstancedMesh).dispose();
      for (const shape of used) shape.dispose();
    },
  };
}

/** `share` of `colour`, from all of it down to none, which is the clay. The hue stays and only its strength and light go: a mix of amber and grey-blue would turn pink. */
function paler(colour: Color, clay: Color, share: number): Color {
  if (share === 0) return colour.copy(clay);
  const [full, none] = [colour.getHSL({ h: 0, s: 0, l: 0 }, SRGBColorSpace), clay.getHSL({ h: 0, s: 0, l: 0 }, SRGBColorSpace)];
  return colour.setHSL(full.h, full.s * share, none.l + (full.l - none.l) * share, SRGBColorSpace);
}

/** Colours each changed part of `changed` by what happened to it: pale, and the `chosen` ones in full. With `only`, the parts of every other kind are plain clay. */
export function colourChanges(changed: Group, kinds: ReadonlyMap<string, CompareKind>, { chosen, only, dark }: { chosen: ReadonlySet<string> | null; only: CompareKind | null; dark: boolean }) {
  const colour = new Color();
  const clay = new Color(stageCompare.clay[dark ? "dark" : "light"]);
  const shareOf = (path: string, kind: CompareKind) => (chosen?.has(path) ? 1 : only && kind !== only ? 0 : chosen ? PALE.aside : PALE.rest);
  for (const drawn of changed.children as InstancedMesh[]) {
    (drawn.userData.paths as string[]).forEach((path, copy) => {
      const kind = kinds.get(path)!;
      drawn.setColorAt(copy, paler(colour.set(stageCompare[kind]), clay, shareOf(path, kind)));
    });
    drawn.instanceColor!.needsUpdate = true;
  }
}

/**
 * The parts of `changed` at `paths` once more, to show through whatever stands in front of them: a part
 * you chose is never out of sight, and with `faint` what changed inside a closed machine shows at all. Null
 * when none of them changed. Remove its drawings before the parts go.
 */
export function throughAll(changed: Group, paths: ReadonlySet<string>, kinds: ReadonlyMap<string, CompareKind>, clay: Clay, faint = false): Group | null {
  const through = new Group();
  const place = new Matrix4();
  const colour = new Color();
  for (const drawn of changed.children as InstancedMesh[]) {
    const own = (drawn.userData.paths as string[]).flatMap((path, copy) => (paths.has(path) ? [{ path, copy }] : []));
    // You see through a pane anyway, so as a hint it would only cover what is behind it.
    if (own.length === 0 || (faint && isPane(drawn))) continue;
    for (const layer of ["seen", "hidden"] as const) {
      const copies = new InstancedMesh(drawn.geometry, faint && layer === "hidden" ? clay.faint : clay[layer], own.length);
      own.forEach(({ path, copy }, at) => {
        drawn.getMatrixAt(copy, place);
        copies.setMatrixAt(at, place);
        copies.setColorAt(at, colour.set(stageCompare[kinds.get(path)!]));
      });
      copies.matrixAutoUpdate = false;
      copies.matrix.copy(drawn.matrix);
      copies.renderOrder = GHOST_ORDER[layer];
      through.add(copies);
    }
  }
  return through.children.length > 0 ? through : null;
}

/** The pieces of `parts` at any of `paths`, each once. */
export const piecesAt = (parts: PartIndex, paths: readonly string[]): Piece[] => paths.flatMap((path) => parts.piecesOf(path));
