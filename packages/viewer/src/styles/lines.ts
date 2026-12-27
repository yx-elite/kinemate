import { type BufferGeometry, CustomBlending, DoubleSide, InstancedMesh, type Material, Matrix4, MaxEquation, Mesh, type Object3D, OneFactor, type PerspectiveCamera, type Scene, ShaderMaterial, Vector2, Vector3, type WebGLRenderer, type WebGLRenderTarget } from "three";
import { edgesOf } from "./edges.ts";
import { bareWith, compileAs, eachSolid, without, withoutShadow } from "./guide.ts";
import type { Screen } from "./screen.ts";
import { DEPTHS, LINES_FRAGMENT, LINES_VERTEX } from "./shaders.ts";

/** How strong the lines of a thing are, beside the machine's, and whether it has things that lie flat on each other, such as paint on a floor. */
export type Lined = { thing: Object3D; strength: number; whole?: boolean; flat?: boolean };

/** A line shorter than this many pixels, and any line of a thing with a smaller radius than that, is left out. */
const SHORTEST = 0.8;
const SMALLEST = 2.2;
/** How long the page waits for lines that are worked out beside it, in milliseconds. */
const SLICE_MS = 8;

const place = new Matrix4();
const spot = new Vector3();
/** How many lines of `shape` are long enough to see where `mesh` stands, counted from the longest. */
function seenOf(mesh: Mesh, shape: BufferGeometry, eye: Vector3, perMetre: number): number {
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
    if (lengths[middle]! * pixels >= SHORTEST) low = middle + 1;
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
  const materials = new Map<string, ShaderMaterial>();
  const materialFor = (own: Material, strength: number, flat: boolean, far: number) => {
    const name = [strength, flat, own.clippingPlanes?.length, far].join();
    let found = materials.get(name);
    if (!found) {
      found = new ShaderMaterial({
        vertexShader: LINES_VERTEX,
        fragmentShader: LINES_FRAGMENT,
        uniforms: { ...shared, uStrength: { value: strength }, uFlat: { value: flat ? 1 : 0 }, uFull: { value: far } },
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
      materials.set(name, found);
    }
    found.clippingPlanes = own.clippingPlanes;
    return found;
  };
  /** The strips of a shape go with it. */
  const drop = ({ target }: { target: BufferGeometry }) => {
    target.removeEventListener("dispose", drop);
    strips.get(target)?.dispose();
    strips.delete(target);
  };
  /** The strips of `shape`, worked out the first time they are asked for. */
  const stripsOf = (shape: BufferGeometry) => {
    let found = strips.get(shape);
    if (!found) {
      strips.set(shape, (found = edgesOf(shape)));
      shape.addEventListener("dispose", drop);
    }
    return found;
  };
  const lineOf = (own: Material, { strength, flat = false }: Lined, shape: BufferGeometry) => materialFor(own, strength, flat, shape.userData.far as number);
  return {
    /** Works the lines of `things` out a few at a time, so the page never stands still for them, and has their shaders made. */
    async warm(camera: PerspectiveCamera, things: readonly Lined[]) {
      const shapes = new Set<BufferGeometry>();
      eachSolid(things, camera, [], ({ geometry }) => geometry.getAttribute("normal") && shapes.add(geometry));
      let since = performance.now();
      for (const shape of shapes) {
        stripsOf(shape);
        if (performance.now() - since < SLICE_MS) continue;
        await new Promise((resolve) => setTimeout(resolve));
        since = performance.now();
      }
      compileAs(renderer, scene, camera, things, screen.guide, (piece, own, thing) => {
        const shape = strips.get(piece.geometry);
        return shape && lineOf(own, thing, shape);
      });
      screen.warm([depths], []);
    },
    draw(camera: PerspectiveCamera, straight: Matrix4, things: readonly Lined[], into: WebGLRenderTarget, look: { wide: number; near: number; far: number }) {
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
        if (!piece.geometry.getAttribute("normal")) return void hidden.push(piece);
        const shape = stripsOf(piece.geometry);
        const seen = seenOf(piece, shape, eye, perMetre);
        // One shape may stand for several meshes: the nearest of them says how much of it is drawn.
        const most = ranges.has(shape) ? Math.max(ranges.get(shape)!, seen) : seen;
        ranges.set(shape, most);
        shape.setDrawRange(0, most * 6);
        if (seen === 0) return void hidden.push(piece);
        swapped.push([piece, piece.geometry, own]);
        piece.geometry = shape;
        piece.material = lineOf(own, thing, shape);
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
