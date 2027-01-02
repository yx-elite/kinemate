import { BufferGeometry, Float32BufferAttribute, InstancedBufferAttribute, InstancedMesh, Mesh, MeshBasicMaterial, Vector3 } from "three";
import type { LineLook } from "./styles/lines.ts";

// The lines of a machine that is being made. The code of the outline style draws them all in one picture, which is laid
// over the stage (`make-ink.ts`): here is only which lines there are and how strong they are.

/** What a line belongs to, and so its colour: a drawing and what is only planned, the creases of a real part, or a fault. */
const INTO = { drawing: new Vector3(1, 0, 0), crease: new Vector3(0, 1, 0), fault: new Vector3(0, 0, 1) };
export type LineKind = keyof typeof INTO;
/** How strong the edges of a fault show through what stands in front of them. */
const THROUGH = 0.3;
/** How wide the lines of a fault are, beside the others. */
const FAULT_WIDE = 1.75;

/** How the lines of something look. `there` is how much of all lines of the machine there is. */
export const lineLook = (kind: LineKind, there: { value: number }, more: Partial<Pick<LineLook, "wide" | "bare" | "all">> = {}): LineLook => ({ strength: { value: 1 }, there, into: INTO[kind], wide: 1, through: { value: 0 }, bare: false, ...more });
export const faultLook = () => Object.assign(lineLook("fault", { value: 1 }, { wide: FAULT_WIDE }), { through: { value: THROUGH } });

/** What a mesh is that has only lines: its shape is empty, so the picture of the solids has nothing to draw. */
const NOTHING = new MeshBasicMaterial({ depthWrite: false, colorWrite: false });
export function onlyLines(ends: Float32Array, look: LineLook): Mesh {
  const shape = new BufferGeometry().setAttribute("position", new Float32BufferAttribute([], 3));
  shape.userData.lines = ends;
  const mesh = new Mesh(shape, NOTHING);
  mesh.frustumCulled = false;
  mesh.userData.line = look;
  return mesh;
}
/** The same for as many copies as `places` has. */
export function onlyLinesOf(ends: Float32Array, places: InstancedBufferAttribute, seen: InstancedBufferAttribute, look: LineLook): InstancedMesh {
  const one = onlyLines(ends, look);
  one.geometry.setAttribute("seen", seen);
  const mesh = new InstancedMesh(one.geometry, NOTHING, 0);
  mesh.instanceMatrix = places;
  mesh.count = places.count;
  mesh.frustumCulled = false;
  mesh.userData.line = look;
  return mesh;
}

/** How much of each copy is seen: of its body, and of its edges. All of it, until somebody says otherwise. */
export const seenAll = (copies: number) => new InstancedBufferAttribute(new Float32Array(copies * 2).fill(1), 2);
