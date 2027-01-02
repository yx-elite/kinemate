import { type BufferGeometry, CustomBlending, DoubleSide, InstancedMesh, type Material, Matrix4, MaxEquation, Mesh, type Object3D, OneFactor, type PerspectiveCamera, type Scene, ShaderMaterial, Vector2, Vector3, type WebGLRenderer, type WebGLRenderTarget } from "three";
import { edgesOf, linesOf } from "./edges.ts";
import { bareWith, compileAs, eachSolid, without, withoutShadow } from "./guide.ts";
import type { Screen } from "./screen.ts";
import { DEPTHS, LINES_FRAGMENT, LINES_VERTEX } from "./shaders.ts";

/** How strong the lines of a thing are, beside the machine's, and whether it has things that lie flat on each other, such as paint on a floor. */
export type Lined = { thing: Object3D; strength: number; whole?: boolean; flat?: boolean; takes?: (piece: Mesh) => boolean };
/**
 * How the lines of one piece are drawn when it says so itself, as `userData.line`: how strong, and how much of them is `there`, which may change
 * with every picture, and into which of the picture's colours they go. `wide` is their width beside the others', `through` how much of them
 * shows through what stands before them, and `bare` is for lines that run along no solid. Its shape may have its lines ready, as `userData.lines`.
 */
export type LineLook = { strength: { value: number }; there: { value: number }; into: Vector3; wide: number; through: { value: number }; bare: boolean; /** However short one is, it is drawn: a small circle has short pieces. */ all?: boolean };

/** A line shorter than this many pixels, and any line of a thing with a smaller radius than that, is left out. */
const SHORTEST = 0.8;
const SMALLEST = 2.2;
/** How long the page waits for lines that are worked out beside it, in milliseconds. */
const SLICE_MS = 8;

const [WHOLE, NONE] = [{ value: 1 }, { value: 0 }];
const FIRST = new Vector3(1, 0, 0);
/** Whether a shape has lines: those of its solid, or its own. */
const hasLines = (shape: BufferGeometry) => shape.hasAttribute("normal") || Boolean(shape.userData.lines);

const place = new Matrix4();
const spot = new Vector3();
/** How many lines of `shape` are long enough to see where `mesh` stands, counted from the longest. */
function seenOf(mesh: Mesh, shape: BufferGeometry, eye: Vector3, perMetre: number, shortest: number): number {
  const { center, radius } = shape.boundingSphere!;
  const { lengths } = shape.userData as { lengths: Float32Array };
  let scale = 0;
  let near = Infinity;
  const look = () => {
    const size = place.getMaxScaleOnAxis();
    if (size === 0) return;
    scale = Math.max(scale, size);
    near = Math.min(near, spot.copy(center).applyMatrix4(place).distanceTo(eye) - radius * size);
  };
  if (mesh instanceof InstancedMesh)
    for (let copy = 0; copy < mesh.count; copy++) {
      mesh.getMatrixAt(copy, place);
      place.premultiply(mesh.matrixWorld);
      look();
    }
  else {
    place.copy(mesh.matrixWorld);
    look();
  }
  if (scale === 0) return 0;
  const pixels = (perMetre * scale) / Math.max(near, 1e-3);
  if (radius * pixels < SMALLEST) return 0;
  let [low, high] = [0, lengths.length];
  while (low < high) {
    const middle = (low + high) >> 1;
    if (lengths[middle]! * pixels >= shortest) low = middle + 1;
    else high = middle;
  }
  return low;
}

/** Draws the edges of solids as real lines, as wide on every screen: hidden where the guide has something before them. */
export function createLines(renderer: WebGLRenderer, scene: Scene, screen: Screen) {
  const depths = screen.pass(DEPTHS, { tDepth: null }, "depth");
  const strips = new Map<BufferGeometry, BufferGeometry>();
  const shared = {
    tDepth: { value: null as unknown },
    tGuide: { value: null as unknown },
    uToView: { value: new Matrix4() },
    uStraight: { value: new Matrix4() },
    uFromStraight: { value: new Matrix4() },
    uSize: { value: new Vector2() },
    uGuide: { value: new Vector2() },
    uWide: { value: 1 },
    uNear: { value: 1 },
    uFar: { value: 2 },
    uSpan: { value: 0.01 },
  };
  const materialOf = ({ strength, there, into, wide, through, flat, far }: Omit<LineLook, "bare"> & { flat: boolean; far: number }, defines: Record<string, string> = {}) =>
    new ShaderMaterial({
      vertexShader: LINES_VERTEX,
      fragmentShader: LINES_FRAGMENT,
      uniforms: { ...shared, uStrength: strength, uThere: there, uInto: { value: into }, uWider: { value: wide }, uThrough: through, uFlat: { value: flat ? 1 : 0 }, uFull: { value: far } },
      defines,
      clipping: true,
      side: DoubleSide,
      depthTest: true,
      depthWrite: false,
      // Where lines meet, the strongest one shows: two on one place are no darker than one.
      blending: CustomBlending,
      blendEquation: MaxEquation,
      blendSrc: OneFactor,
      blendDst: OneFactor,
      transparent: true,
    });
  const materials = new Map<string, ShaderMaterial>();
  const materialFor = (own: Material, strength: number, flat: boolean, far: number) => {
    const name = [strength, flat, own.clippingPlanes?.length, far].join();
    let found = materials.get(name);
    if (!found) {
      found = materialOf({ strength: { value: strength }, there: WHOLE, into: FIRST, wide: 1, through: NONE, flat, far });
      materials.set(name, found);
    }
    found.clippingPlanes = own.clippingPlanes;
    return found;
  };
  /** The strips of a shape go with it. */
  const drop = ({ target }: { target: BufferGeometry }) => {
    target.removeEventListener("dispose", drop);
    const gone = strips.get(target);
    (gone?.userData.material as ShaderMaterial | undefined)?.dispose();
    gone?.dispose();
    strips.delete(target);
  };
  /** The strips of `shape`, worked out the first time they are asked for. */
  const stripsOf = (shape: BufferGeometry) => {
    let found = strips.get(shape);
    if (!found) {
      const ready = shape.userData.lines as Float32Array | undefined;
      strips.set(shape, (found = ready ? linesOf(ready) : edgesOf(shape)));
      if (shape.hasAttribute("seen")) found.setAttribute("seen", shape.getAttribute("seen"));
      shape.addEventListener("dispose", drop);
    }
    return found;
  };
  /** The material for a piece with a look of its own. It goes with its strips. */
  const ownFor = (look: LineLook, shape: BufferGeometry, own: Material) => {
    const made = (shape.userData.material ??= materialOf({ strength: look.strength, there: look.there, into: look.into, wide: look.wide, through: look.through, flat: false, far: shape.userData.far as number }, { KM_SOFT: "", ...(shape.hasAttribute("seen") && { KM_SEEN: "" }), ...(look.bare && { KM_BARE: "" }) })) as ShaderMaterial;
    // What shows through a solid must get past the depth that is there.
    made.depthTest = look.through.value === 0;
    made.clippingPlanes = own.clippingPlanes;
    return made;
  };
  const lineOf = (own: Material, { strength, flat = false }: Lined, shape: BufferGeometry, look?: LineLook) => (look ? ownFor(look, shape, own) : materialFor(own, strength, flat, shape.userData.far as number));
  return {
    /** Works the lines of `things` out a few at a time, so the page never stands still for them, and has their shaders made. */
    async warm(camera: PerspectiveCamera, things: readonly Lined[]) {
      const shapes = new Set<BufferGeometry>();
      eachSolid(things, camera, [], ({ geometry }) => hasLines(geometry) && shapes.add(geometry));
      let since = performance.now();
      for (const shape of shapes) {
        stripsOf(shape);
        if (performance.now() - since < SLICE_MS) continue;
        await new Promise((resolve) => setTimeout(resolve));
        since = performance.now();
      }
      compileAs(renderer, scene, camera, things, screen.guide, (piece, own, thing) => {
        const shape = strips.get(piece.geometry);
        return shape && lineOf(own, thing, shape, piece.userData.line as LineLook | undefined);
      });
      screen.warm([depths], []);
    },
    draw(camera: PerspectiveCamera, straight: Matrix4, things: readonly Lined[], into: WebGLRenderTarget, look: { wide: number; near: number; far: number; /** Lines shorter than this many pixels are left out. */ shortest?: number }) {
      shared.tDepth.value = screen.guide.depthTexture;
      shared.tGuide.value = screen.guide.texture;
      shared.uToView.value.copy(camera.projectionMatrixInverse);
      shared.uStraight.value.copy(straight);
      shared.uFromStraight.value.copy(straight).invert();
      shared.uSize.value.set(screen.size.width, screen.size.height);
      shared.uGuide.value.set(screen.guide.width, screen.guide.height);
      shared.uWide.value = look.wide;
      shared.uNear.value = look.near;
      shared.uFar.value = look.far;
      shared.uSpan.value = camera.near;
      const swapped: [Mesh, BufferGeometry, Material][] = [];
      const hidden: Object3D[] = [];
      const ranges = new Map<BufferGeometry, number>();
      const eye = camera.getWorldPosition(new Vector3());
      const perMetre = (camera.projectionMatrix.elements[5]! * screen.size.height) / 2;
      eachSolid(things, camera, hidden, (piece, own, thing) => {
        if (!hasLines(piece.geometry)) return void hidden.push(piece);
        const shape = stripsOf(piece.geometry);
        const seen = seenOf(piece, shape, eye, perMetre, (piece.userData.line as LineLook | undefined)?.all ? 0 : (look.shortest ?? SHORTEST));
        // One shape may stand for several meshes: the nearest of them says how much of it is drawn.
        const most = ranges.has(shape) ? Math.max(ranges.get(shape)!, seen) : seen;
        ranges.set(shape, most);
        shape.setDrawRange(0, most * 6);
        if (seen === 0) return void hidden.push(piece);
        swapped.push([piece, piece.geometry, own]);
        piece.geometry = shape;
        piece.material = lineOf(own, thing, shape, piece.userData.line as LineLook | undefined);
      });
      screen.cover(depths, into, { tDepth: screen.guide.depthTexture });
      try {
        without(hidden, () => bareWith(scene, things, () => withoutShadow(renderer, () => screen.draw(scene, camera, into, true))));
      } finally {
        for (const [piece, shape, own] of swapped) {
          piece.geometry = shape;
          piece.material = own;
        }
      }
    },
    dispose() {
      for (const material of materials.values()) material.dispose();
      for (const shape of [...strips.keys()]) drop({ target: shape });
    },
  };
}
export type Lines = ReturnType<typeof createLines>;
