import { type Document, type GLTF, MathUtils, type mat4, type Mesh, NodeIO, type vec3, type vec4 } from "@gltf-transform/core";
import { EXTMeshGPUInstancing, EXTMeshoptCompression, type InstancedMesh, KHRMeshQuantization } from "@gltf-transform/extensions";
import { MeshoptDecoder } from "meshoptimizer";

/** One copy a packed model draws: its path in the tree, where it sits, and the mesh it draws. */
export type DrawnCopy = { path: string; matrix: mat4; mesh: Mesh; shared: boolean };

/** The glTF extensions a packed model uses: shared drawings, compression, and positions in fewer bytes. */
export const PACKED_EXTENSIONS = [EXTMeshGPUInstancing, EXTMeshoptCompression, KHRMeshQuantization];

/** Opens a packed model.glb or model-far.glb, for checking what it draws. */
export async function readModel(glb: Uint8Array): Promise<Document> {
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(PACKED_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder });
  return io.readBinary(glb);
}

/** A copy of the GLB `glb` with its JSON changed by `edit`, the way someone could change a file by hand, for tests. */
export function editGlb(glb: Uint8Array, edit: (json: GLTF.IGLTF) => void): Uint8Array {
  const bytes = Buffer.from(glb);
  const length = bytes.readUInt32LE(12);
  const json = JSON.parse(bytes.subarray(20, 20 + length).toString("utf8"));
  edit(json);
  const text = Buffer.from(JSON.stringify(json));
  const padded = Buffer.concat([text, Buffer.alloc(-text.length & 3, " ")]);
  const rest = bytes.subarray(20 + length);
  const head = Buffer.alloc(20);
  [0x46546c67, 2, 20 + padded.length + rest.length, padded.length, 0x4e4f534a].forEach((value, i) => head.writeUInt32LE(value, i * 4));
  return Buffer.concat([head, padded, rest]);
}

/** Every copy a packed model draws, in order: a shared drawing draws one copy per path. */
export function drawnCopies(doc: Document): DrawnCopy[] {
  return doc
    .getRoot()
    .getDefaultScene()!
    .listChildren()
    .flatMap((node): DrawnCopy[] => {
      const { paths } = node.getExtras() as { paths: string[] };
      const mesh = node.getMesh()!;
      const batch = node.getExtension<InstancedMesh>("EXT_mesh_gpu_instancing");
      if (!batch) return [{ path: paths[0], matrix: node.getWorldMatrix(), mesh, shared: false }];
      return paths.map((path, i) => {
        const element = (name: string, empty: number[]) => batch.getAttribute(name)?.getElement(i, []) ?? empty;
        const instance = MathUtils.compose(element("TRANSLATION", [0, 0, 0]) as vec3, element("ROTATION", [0, 0, 0, 1]) as vec4, element("SCALE", [1, 1, 1]) as vec3, [] as unknown as mat4);
        return { path, matrix: multiply(node.getWorldMatrix(), instance), mesh, shared: true };
      });
    });
}

/** The smallest and the largest corner of what a copy draws, in metres in the model. */
export function worldBox({ matrix, mesh }: DrawnCopy): [number[], number[]] {
  const low = [Infinity, Infinity, Infinity];
  const high = [-Infinity, -Infinity, -Infinity];
  for (const primitive of mesh.listPrimitives()) {
    const position = primitive.getAttribute("POSITION")!;
    for (let i = 0; i < position.getCount(); i++) {
      const point = place(matrix, position.getElement(i, []));
      for (let axis = 0; axis < 3; axis++) {
        low[axis] = Math.min(low[axis], point[axis]);
        high[axis] = Math.max(high[axis], point[axis]);
      }
    }
  }
  return [low, high];
}

/** Where `matrix` puts the point `at`. */
export function place(matrix: mat4, at: number[]): number[] {
  return [0, 1, 2].map((row) => matrix[row] * at[0] + matrix[row + 4] * at[1] + matrix[row + 8] * at[2] + matrix[row + 12]);
}

/** `a` times `b`, both column by column, as glTF keeps them. */
export function multiply(a: mat4, b: mat4): mat4 {
  const out = new Array<number>(16).fill(0);
  for (let col = 0; col < 4; col++) for (let row = 0; row < 4; row++) for (let k = 0; k < 4; k++) out[col * 4 + row] += a[k * 4 + row] * b[col * 4 + k];
  return out as unknown as mat4;
}
