import { stageMark } from "@kinemate/design/tokens";
import { type Box3, Group, type Material, MeshMatcapMaterial, type Object3D, type Plane, Raycaster, Vector3 } from "three";
import { createOverlay, type PlaceOf, shadingBall } from "./overlay.ts";
import type { PartIndex, Piece } from "./part-index.ts";
import { type Hides, meets } from "./picking.ts";
import { easeInOut } from "./views.ts";

/** At most this many parts turn see-through at once: the ones closest to what is looked at. */
export const MOST_SEE_THROUGH = 40;

/**
 * Where the rays aim inside what is looked at: a grid of 3 × 3 × 3 points from 10% to 90% of its
 * box along each side, so they always enter the box. 27 rays.
 */
const AIM = [0.1, 0.5, 0.9];

/**
 * The parts in the way of what is looked at: every part a ray from the camera at `from` meets
 * before it enters the box `target`, in the scene. Rays aim at points spread through the box. The
 * pieces `skip` says (hidden ones, and what is looked at itself) and what `cut` takes away let the
 * rays through and never count. At most `MOST_SEE_THROUGH` paths, the ones closest to the box
 * first. None when the camera stands inside the box. The model's places must be up to date.
 */
export function inTheWay(model: Object3D, parts: PartIndex, from: Vector3, target: Box3, skip: Hides, cut: readonly Plane[] = []): string[] {
  if (target.isEmpty() || target.containsPoint(from)) return [];
  const raycaster = new Raycaster();
  const size = target.getSize(new Vector3());
  const edge = size.length() * 1e-4;
  const point = new Vector3();
  const entry = new Vector3();
  /** How far in front of the box each part was met, at its closest. */
  const gaps = new Map<string, number>();
  for (const x of AIM) {
    for (const y of AIM) {
      for (const z of AIM) {
        point.set(x, y, z).multiply(size).add(target.min);
        raycaster.set(from, point.clone().sub(from).normalize());
        if (!raycaster.ray.intersectBox(target, entry)) continue;
        // The ray stops a hair before the box, so a face right on its edge (the target's own, or
        // a part that only touches it) is never in the way.
        const reach = from.distanceTo(entry) - edge;
        raycaster.far = reach;
        for (const hit of meets(model, raycaster, skip, cut)) {
          const path = parts.pathOf({ mesh: hit.object, copy: hit.instanceId });
          if (path === undefined) continue;
          const gap = reach - hit.distance;
          if (gap < (gaps.get(path) ?? Number.POSITIVE_INFINITY)) gaps.set(path, gap);
        }
      }
    }
  }
  return [...gaps]
    .sort((a, b) => a[1] - b[1])
    .slice(0, MOST_SEE_THROUGH)
    .map(([path]) => path);
}

/** How long a part takes to turn see-through, or solid again, in milliseconds. */
export const FADE_MS = 350;

/** Cuts `copy` where its `source` is cut now, and shows the same sides of it. They share the planes, so a cut you drag moves in both. */
export function cutLike(copy: Material, source: Pick<Material, "clippingPlanes" | "clipShadows" | "side" | "transparent">) {
  copy.clippingPlanes = source.clippingPlanes;
  copy.clipShadows = source.clipShadows;
  // See-through things are drawn in two goes, the far sides first. There a solid's inside would not show in the cut's grey.
  copy.forceSinglePass = source.clippingPlanes !== null && !source.transparent;
  if (copy.side === source.side) return;
  copy.side = source.side;
  copy.needsUpdate = true;
}

/** A part's own material, drawn see-through by `fade`: 1 shows it whole, 0 not at all. */
export function fadingCopy(source: Material, fade: { value: number }): Material {
  const copy = source.clone();
  // A clone keeps neither the finish's shader lines nor its switches: they come over by hand.
  copy.defines = source.defines && { ...source.defines };
  // A clone has planes of its own, which no cut would move.
  cutLike(copy, source);
  copy.onBeforeCompile = (shader, renderer) => {
    source.onBeforeCompile(shader, renderer);
    shader.uniforms.kmFade = fade;
    // At the very end, so it fades every finish, also glass and light, which write their own colour.
    shader.fragmentShader = `uniform float kmFade;\n${shader.fragmentShader.replace("#include <premultiplied_alpha_fragment>", "gl_FragColor.a *= kmFade;\n#include <premultiplied_alpha_fragment>")}`;
  };
  copy.customProgramCacheKey = () => `${source.customProgramCacheKey()}|fading`;
  copy.transparent = true;
  copy.userData.kmFade = fade;
  copy.userData.kmOpaque = !source.transparent;
  return copy;
}

/**
 * Parts on their way to see-through, see-through, or on their way back, that all fade together: the
 * same step `at` (0 solid, 1 see-through) going the same way, toward `to`. Drawn twice where they
 * stand: as glass that fades in, and in their own materials that fade out.
 */
type Layer = {
  paths: Set<string>;
  at: number;
  to: 0 | 1;
  /** How much of the glass shows, and how much of the parts' own look. */
  fades: { glass: { value: number }; own: { value: number } };
  materials: Material[];
  /** The copy of each of the parts' own materials. */
  copies: ReadonlyMap<Material, Material>;
  overlays: ReturnType<typeof createOverlay>[];
};
type Step = { at: number; to: 0 | 1 };

/**
 * Parts drawn see-through: faint cool-grey glass, fuller at the outline, so you see what is behind
 * them and still know they are there. Never lime, which marks the selected part. The parts' own
 * pieces stay hidden meanwhile (see `createHiding`), so a click goes through them; the glass is an
 * overlay, drawn where they stand, and casts no shadow.
 *
 * A part never jumps: it fades from its own look into glass in `FADE_MS`, and back the same way. Its
 * own pieces stay hidden until it is solid again, while a copy in its own materials fades.
 */
export function createSeeThrough(fadeMs = FADE_MS) {
  const ball = shadingBall(stageMark.glass, [
    [0, 0.5, 0.1],
    [0.7, 0.4, 0.16],
    [0.9, 0.2, 0.4],
    [1, 0.1, 0.6],
  ]);
  /** Glass that shows by `fade`. A matcap material shows only the ball's colour: its alpha, how much of the glass shows, is added here. */
  const glassFor = (fade: { value: number }) => {
    const glass = new MeshMatcapMaterial({ matcap: ball, toneMapped: false, transparent: true, depthWrite: false });
    glass.onBeforeCompile = (shader) => {
      shader.uniforms.kmFade = fade;
      shader.fragmentShader = `uniform float kmFade;\n${shader.fragmentShader.replace("#include <opaque_fragment>", "diffuseColor.a *= matcapColor.a * kmFade;\n#include <opaque_fragment>")}`;
    };
    glass.userData.kmGlass = fade;
    return glass;
  };
  const group = new Group();
  let layers: Layer[] = [];
  /** The pieces of each part held hidden, and where its copies stand, kept for the next rebuild. */
  let pieces = new Map<string, readonly Piece[]>();
  let placeOf: PlaceOf | undefined;
  /** The held pieces, by mesh: the copy's number, or -1 for a mesh drawn once. */
  const held = new Map<Object3D, Set<number>>();
  let before: number | undefined;

  const drop = (layer: Layer) => {
    for (const overlay of layer.overlays) overlay.clear();
    for (const material of layer.materials) material.dispose();
  };
  /** Shows `layer`'s step: the glass by it, the parts' own look by what is left. */
  const paintAt = (layer: Layer) => {
    layer.fades.glass.value = easeInOut(layer.at);
    layer.fades.own.value = 1 - layer.fades.glass.value;
    layer.overlays[1]!.group.visible = layer.at < 1;
  };
  /** Draws every layer again, from `steps`: each part's step and way. */
  const build = (steps: ReadonlyMap<string, Step>) => {
    for (const layer of layers) drop(layer);
    group.clear();
    held.clear();
    const byStep = new Map<string, Layer>();
    for (const [path, step] of steps) {
      const key = `${step.to}:${step.at}`;
      let layer = byStep.get(key);
      if (!layer) {
        layer = { paths: new Set(), ...step, fades: { glass: { value: 0 }, own: { value: 1 } }, materials: [], copies: new Map(), overlays: [] };
        byStep.set(key, layer);
      }
      layer.paths.add(path);
    }
    layers = [...byStep.values()];
    for (const layer of layers) {
      const shown = [...layer.paths].flatMap((path) => pieces.get(path) ?? []);
      for (const { mesh, copy } of shown) held.set(mesh, (held.get(mesh) ?? new Set()).add(copy ?? -1));
      const copies = new Map<Material, Material>();
      const own = (source: Material) => copies.get(source) ?? copies.set(source, fadingCopy(source, layer.fades.own)).get(source)!;
      const glassMaterial = glassFor(layer.fades.glass);
      const glass = createOverlay(glassMaterial);
      const solid = createOverlay((mesh) => (Array.isArray(mesh.material) ? mesh.material.map(own) : own(mesh.material)));
      glass.show(shown, placeOf);
      solid.show(shown, placeOf);
      layer.materials = [glassMaterial, ...copies.values()];
      layer.copies = copies;
      layer.overlays = [glass, solid];
      group.add(solid.group, glass.group);
      paintAt(layer);
    }
  };
  const steps = () => new Map<string, Step>(layers.flatMap((layer) => [...layer.paths].map((path): [string, Step] => [path, { at: layer.at, to: layer.to }])));
  /** Draws the parts in `next` again, without those that turned solid, and forgets those. */
  const keep = (next: Map<string, Step>) => {
    for (const [path, step] of next) if (step.at === 0 && step.to === 0) next.delete(path);
    pieces = new Map([...pieces].filter(([path]) => next.has(path)));
    build(next);
  };

  return {
    /** Add this to the scene. */
    group,
    /** The paths whose own pieces must stay hidden: see-through, or fading either way. */
    held: () => layers.flatMap((layer) => [...layer.paths]),
    /** Whether `piece` is held hidden. */
    has: ({ mesh, copy }: Piece) => held.get(mesh)?.has(copy ?? -1) === true,
    /**
     * Makes the parts `want` see-through, by their pieces: the new ones fade in, and the ones left
     * out fade back to solid. The model must stand where it will be drawn; `place` says where a
     * hidden copy stands.
     */
    set(want: ReadonlyMap<string, readonly Piece[]>, place: PlaceOf) {
      placeOf = place;
      const next = steps();
      for (const [path, step] of next) if (!want.has(path)) next.set(path, { ...step, to: 0 });
      for (const [path, own] of want) {
        next.set(path, { at: next.get(path)?.at ?? 0, to: 1 });
        pieces.set(path, own);
      }
      if (fadeMs === 0) for (const step of next.values()) step.at = step.to;
      before = undefined;
      keep(next);
    },
    /**
     * Moves every fade on to the moment `now`, in milliseconds. Says whether anything faded, so the
     * picture is drawn again, and whether a part turned solid, so its own pieces may show again.
     */
    step(now: number): { fading: boolean; solid: boolean } {
      const passed = before === undefined ? 0 : (now - before) / fadeMs;
      before = now;
      let fading = false;
      let solid = false;
      for (const layer of layers) {
        if (layer.at === layer.to) continue;
        layer.at = layer.to === 1 ? Math.min(1, layer.at + passed) : Math.max(0, layer.at - passed);
        paintAt(layer);
        fading = true;
        solid ||= layer.to === 0 && layer.at === 0;
      }
      if (solid) keep(steps());
      if (!fading) before = undefined;
      return { fading, solid };
    },
    /** Cuts the parts that fade as the model's own materials are cut by now: a cut came or went. */
    recut() {
      for (const { copies } of layers) for (const [source, copy] of copies) cutLike(copy, source);
    },
    /** Drops the see-through parts that are not among `still` at once, with no fade: they are hidden now. The others stay at their step, drawn by the pieces of theirs that still show. */
    only(still: ReadonlyMap<string, readonly Piece[]>) {
      pieces = new Map(still);
      build(new Map([...steps()].filter(([path]) => still.has(path))));
    },
    /** Makes every part solid at once, with no fade. */
    clear() {
      pieces.clear();
      before = undefined;
      build(new Map());
    },
    dispose() {
      for (const layer of layers) drop(layer);
      layers = [];
      group.clear();
      ball.dispose();
    },
  };
}
