import { DoubleSide, FrontSide, Group, type Material, Matrix4, MeshBasicMaterial, MeshDepthMaterial, type Object3D, type Plane } from "three";
import { createOverlay } from "./overlay.ts";
import type { Piece } from "./part-index.ts";
import type { Pose } from "./poses.ts";
import { cutLike, fadingCopy } from "./see-through.ts";

/**
 * A carried thing that fades, or a copy of one: its pieces, all of them showing, its pose, and the
 * pose its pieces stand at now: its own, or for a copy the one of the thing it copies.
 */
export type FadingThing = { id: string; pieces: readonly Piece[]; pose: Matrix4; drawnAt?: Matrix4 };

/** Drawn after the stage's other see-through things: first the depth of the things that fade, then their colour. */
const DEPTH_ORDER = 1;
const COLOUR_ORDER = 2;

/**
 * The shadow of a thing that fades: its depth, with as many points left out as do not show, spread
 * evenly, so the soft shadow turns as faint as the thing.
 */
function fadingShadow(fade: { value: number }): MeshDepthMaterial {
  const shadow = new MeshDepthMaterial();
  shadow.onBeforeCompile = (shader) => {
    shader.uniforms.kmFade = fade;
    shader.fragmentShader = `uniform float kmFade;\n${shader.fragmentShader.replace("void main() {", "void main() {\n  if (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) >= kmFade) discard;")}`;
  };
  shadow.customProgramCacheKey = () => "fading-shadow";
  return shadow;
}

/**
 * Carried things on their way out of the machine, or back in, such as a pallet: each one drawn at
 * full size where it stands, see-through by how much of it shows, and its shadow as faint. Its own
 * pieces stay hidden meanwhile (see `createHiding`), so a click goes through it; it is drawn once
 * more, as an overlay, in copies of its own materials that fade. Other copies of the same shape,
 * such as the other pallets, stay as they are. Once none of it shows, nothing of it is drawn.
 *
 * Only its front shows, as a glass shape would: its depth is drawn first, with no colour, so its
 * back faces and inner faces never show through its front.
 *
 * A thing's overlay is built once as it starts to fade, and only moves with it after that: one
 * matrix and one number a frame. Its materials are kept while the model stays, so a thing that
 * fades in every cycle makes them once.
 *
 * A copy of a carried thing, such as a pallet the drawing doesn't show, is drawn the same way the
 * whole time, from the pieces of the thing it copies: it has no pieces of its own.
 */
export function createFading() {
  const group = new Group();
  const depth = new MeshBasicMaterial({ colorWrite: false, transparent: true });
  /** Each thing's fade, shared by its materials: its copies of the model's materials, and its shadow. */
  const looks = new Map<string, { fade: { value: number }; copies: Map<Material, Material>; shadow: MeshDepthMaterial }>();
  /** Each thing drawn now: its overlays in one holder, and the turn back from the place it was built at, to the drawing. */
  let drawn = new Map<string, { holder: Group; overlays: ReturnType<typeof createOverlay>[]; fade: { value: number }; back: Matrix4 }>();
  const place = new Matrix4();

  const clear = () => {
    for (const { overlays } of drawn.values()) for (const overlay of overlays) overlay.clear();
    drawn = new Map();
    group.clear();
  };
  /** The thing's look: its fade, a copy of each material that fades by it, and its shadow. */
  const lookOf = (id: string) => {
    let look = looks.get(id);
    if (!look) {
      const fade = { value: 1 };
      looks.set(id, (look = { fade, copies: new Map(), shadow: fadingShadow(fade) }));
    }
    return look;
  };

  return {
    /** Add this to the scene. */
    group,
    /** Draws `things`, and no other. The model must stand where it will be drawn, its things at their poses. */
    show(model: Object3D, things: readonly FadingThing[]) {
      clear();
      model.updateWorldMatrix(true, true);
      for (const { id, pieces, pose, drawnAt = pose } of things) {
        const { fade, copies, shadow } = lookOf(id);
        const own = (source: Material) => copies.get(source) ?? copies.set(source, fadingCopy(source, fade)).get(source)!;
        const overlays = [createOverlay(depth), createOverlay((mesh) => (Array.isArray(mesh.material) ? mesh.material.map(own) : own(mesh.material)))];
        const holder = new Group();
        holder.matrixAutoUpdate = false;
        overlays.forEach((overlay, at) => {
          overlay.show(pieces);
          for (const mesh of overlay.group.children) {
            mesh.renderOrder = at === 0 ? DEPTH_ORDER : COLOUR_ORDER;
            if (at === 0) continue;
            mesh.castShadow = true;
            mesh.customDepthMaterial = shadow;
          }
          holder.add(overlay.group);
        });
        group.add(holder);
        drawn.set(id, { holder, overlays, fade, back: model.matrixWorld.clone().multiply(drawnAt).invert() });
      }
    },
    /** Moves each thing drawn to its pose in `poses`, and shows as much of it as the pose says. */
    place(model: Object3D, poses: ReadonlyMap<string, Pose>) {
      for (const [id, { holder, fade, back }] of drawn) {
        const pose = poses.get(id);
        if (!pose) continue;
        fade.value = pose.shown;
        holder.visible = pose.shown > 0;
        holder.matrix.copy(place.multiplyMatrices(model.matrixWorld, pose.matrix).multiply(back));
        holder.matrixWorldNeedsUpdate = true;
      }
    },
    /** Cuts what is drawn by `planes`, or by none for null, once the model's own materials are cut so. */
    clip(planes: Plane[] | null) {
      cutLike(depth, { clippingPlanes: planes, clipShadows: false, side: planes ? DoubleSide : FrontSide, transparent: false });
      for (const { copies } of looks.values()) for (const [source, copy] of copies) cutLike(copy, source);
    },
    /** Forgets every thing and its materials: the model, or its materials, changed. */
    forget() {
      clear();
      for (const { copies, shadow } of looks.values()) for (const material of [...copies.values(), shadow]) material.dispose();
      looks.clear();
    },
    dispose() {
      this.forget();
      depth.dispose();
    },
  };
}

export type Fading = ReturnType<typeof createFading>;
