import { BackSide, Group, type Material, Mesh, type MeshStandardMaterial, NoBlending, type Object3D, type PerspectiveCamera, type Scene, ShaderMaterial, type WebGLRenderer, type WebGLRenderTarget } from "three";
import type { Screen } from "./screen.ts";
import { GUIDE_FRAGMENT, GUIDE_VERTEX } from "./shaders.ts";

/** What a solid in the guide belongs to: the machine, the hall round it, or the hall's floor. */
export const KIND = { machine: 1, hall: 2, floor: 3 } as const;

/** Runs `draw` while none of `things` shows. */
export function without(things: readonly Object3D[], draw: () => void) {
  const seen = things.filter((thing) => thing.visible);
  for (const thing of seen) thing.visible = false;
  try {
    draw();
  } finally {
    for (const thing of seen) thing.visible = true;
  }
}

/** Runs `draw` while only the things of `shown` show, of all in `scene`. Its lights stay on. */
export function onlyWith(scene: Scene, shown: readonly Object3D[], draw: () => void) {
  without(scene.children.filter((thing) => !shown.includes(thing) && !("isLight" in thing)), draw);
}

/** Runs `draw` with no new shadow: the one that waits stays waiting. */
export function withoutShadow(renderer: WebGLRenderer, draw: () => void) {
  const waits = renderer.shadowMap.needsUpdate;
  renderer.shadowMap.needsUpdate = false;
  try {
    draw();
  } finally {
    renderer.shadowMap.needsUpdate = waits;
  }
}

/** What is see-through hides nothing, and has no lines. */
export const seeThrough = (material: Material) => (material.transparent && !material.alphaTest) || !material.depthWrite || material.side === BackSide;

/** Something whose solids are drawn in a way of its own. With `whole` its see-through ones too. */
type Drawn = { thing: Object3D; whole?: boolean; /** Leaves out what it is false for. */ takes?: (piece: Mesh) => boolean };
/** One of the guide's, with what it belongs to. */
export type Guided = Drawn & { kind: number };

/** Hands every solid of `things` that `camera` sees to `visit`, with its material, and puts what can't be drawn so in `hidden`. */
export function eachSolid<T extends Drawn>(things: readonly T[], camera: PerspectiveCamera, hidden: Object3D[], visit: (piece: Mesh, own: Material, of: T) => void) {
  for (const of of things)
    of.thing.traverseVisible((piece) => {
      if (!(piece instanceof Mesh) || !piece.layers.test(camera.layers)) return;
      const own = piece.material as Material | Material[];
      if (Array.isArray(own) || (!of.whole && seeThrough(own)) || of.takes?.(piece) === false) hidden.push(piece);
      else visit(piece, own, of);
    });
}

/** Has the graphics chip make the shaders of the solids of `things` beside the page, each in the material `materialOf` gives it, for pictures such as `into`. */
export function compileAs<T extends Drawn>(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, things: readonly T[], into: WebGLRenderTarget, materialOf: (piece: Mesh, own: Material, of: T) => Material | undefined) {
  const swapped: [Mesh, Material][] = [];
  eachSolid(things, camera, [], (piece, own, of) => {
    const made = materialOf(piece, own, of);
    if (!made) return;
    swapped.push([piece, own]);
    piece.material = made;
  });
  try {
    renderer.setRenderTarget(into);
    // They stay where they are: the group only names them.
    renderer.compile(Object.assign(new Group(), { children: swapped.map(([piece]) => piece) }), camera, scene);
  } finally {
    renderer.setRenderTarget(null);
    for (const [piece, own] of swapped) piece.material = own;
  }
}

/** Runs `draw` while only `things` show, with nothing behind them, no haze and no light from round them. */
export function bareWith(scene: Scene, things: readonly Drawn[], draw: () => void) {
  const { background, fog, environment } = scene;
  Object.assign(scene, { background: null, fog: null, environment: null });
  try {
    onlyWith(scene, things.map(({ thing }) => thing), draw);
  } finally {
    Object.assign(scene, { background, fog, environment });
  }
}

/**
 * Draws the guide: which way each solid faces, which part it is, what it belongs to and how far away
 * it is. The outline finds its lines in it, the realistic style its shade and its round edges.
 */
export function createGuide(renderer: WebGLRenderer, scene: Scene, screen: Screen) {
  /** The guide's own materials: one for each side, cut and holes a solid may have. */
  const materials = new Map<string, ShaderMaterial>();
  const materialFor = (own: Material, kind: number, some: boolean) => {
    const holes = own.alphaTest > 0 ? ((own as MeshStandardMaterial).alphaMap ?? (own as MeshStandardMaterial).map) : null;
    const name = [kind, some, own.side, own.polygonOffsetFactor, holes?.id, own.clippingPlanes?.length].join();
    let made = materials.get(name);
    if (!made) {
      made = new ShaderMaterial({
        vertexShader: GUIDE_VERTEX,
        fragmentShader: GUIDE_FRAGMENT,
        uniforms: { uKind: { value: kind }, uHoles: { value: holes } },
        defines: { ...(holes && { KM_HOLES: "" }), ...(some && { KM_SEEN: "" }) },
        side: own.side,
        clipping: true,
        blending: NoBlending,
        // A hair further back, so the light, drawn over this depth, always reaches the solid it belongs to.
        polygonOffset: true,
        polygonOffsetFactor: (own.polygonOffset ? own.polygonOffsetFactor : 0) + 0.5,
        polygonOffsetUnits: (own.polygonOffset ? own.polygonOffsetUnits : 0) + 2,
      });
      materials.set(name, made);
    }
    made.clippingPlanes = own.clippingPlanes;
    return made;
  };

  return {
    /** Has the shaders it draws `things` with made beside the page. */
    warm(camera: PerspectiveCamera, things: readonly Guided[]) {
      compileAs(renderer, scene, camera, things, screen.guide, (piece, own, { kind }) => materialFor(own, kind, piece.geometry.hasAttribute("seen")));
    },
    /** Draws the solids of `things`, each with its kind, as `camera` sees them. What is see-through is left out, unless the thing says `whole`. */
    draw(camera: PerspectiveCamera, things: readonly Guided[]) {
      // The ground shows in the guide only.
      const grounds = things.filter(({ kind }) => kind === KIND.floor).map(({ thing }) => thing);
      for (const ground of grounds) ground.visible = true;
      const swapped: [Mesh, Material][] = [];
      const hidden: Object3D[] = [];
      eachSolid(things, camera, hidden, (piece, own, { kind }) => {
        swapped.push([piece, own]);
        piece.material = materialFor(own, kind, piece.geometry.hasAttribute("seen"));
      });
      try {
        without(hidden, () => bareWith(scene, things, () => withoutShadow(renderer, () => screen.draw(scene, camera, screen.guide))));
      } finally {
        for (const [piece, own] of swapped) piece.material = own;
        for (const ground of grounds) ground.visible = false;
      }
    },
    dispose() {
      for (const material of materials.values()) material.dispose();
    },
  };
}
export type Guide = ReturnType<typeof createGuide>;
