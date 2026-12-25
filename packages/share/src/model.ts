import { Document, Logger, type mat4, MathUtils, type Node, type Property, type vec3, type vec4, WebIO } from "@gltf-transform/core";
import { EXTMeshGPUInstancing, EXTMeshoptCompression, type InstancedMesh, KHRMeshQuantization } from "@gltf-transform/extensions";
import type { DrawnBox } from "@kinemate/schema";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";
import type { Rename } from "./renamer.ts";

/** What reads and writes a model file, as Kinemate packs it. */
async function packer(): Promise<WebIO> {
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
  return new WebIO()
    .setLogger(new Logger(Logger.Verbosity.SILENT))
    .registerExtensions([EXTMeshGPUInstancing, EXTMeshoptCompression, KHRMeshQuantization])
    .registerDependencies({ "meshopt.decoder": MeshoptDecoder, "meshopt.encoder": MeshoptEncoder });
}

/** Opens the model file `bytes`, as Kinemate packed it. */
export const openModel = async (bytes: Uint8Array): Promise<Document> => (await packer()).readBinary(bytes);

/** The paths of the parts the model file `bytes` draws. It unpacks no shape, so it is quick. */
export async function pathsIn(bytes: Uint8Array): Promise<string[]> {
  const { json } = await (await packer()).binaryToJSON(bytes);
  return (json.nodes ?? []).flatMap(({ extras }) => pathsFrom(extras));
}

/** A part as the model draws it: its path, and its box as drawn, in mm in the drawing's frame. */
export type DrawnPart = { path: string; box: DrawnBox };

/**
 * Every part `model` draws, with its box. It is the sum the 3D view works out a cycle with (`boxOf` in
 * `@kinemate/viewer`), number for number, so a thing stops at the same place in a file it is not whole in.
 */
export function partsOf(model: Document): DrawnPart[] {
  const boxes = new Map<string, [vec3, vec3]>();
  for (const node of model.getRoot().listNodes()) {
    const world = node.getWorldMatrix();
    const shapes = node.getMesh()?.listPrimitives().map((piece) => piece.getAttribute("POSITION")!) ?? [];
    pathsOf(node).forEach((path, copy) => {
      const own = copyPlace(node, copy);
      let box = boxes.get(path);
      if (!box) boxes.set(path, (box = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]]));
      for (const shape of shapes) {
        const [low, high] = [shape.getMinNormalized([]), shape.getMaxNormalized([])];
        for (let corner = 0; corner < 8; corner++) {
          const at: vec3 = [corner & 1 ? high[0]! : low[0]!, corner & 2 ? high[1]! : low[1]!, corner & 4 ? high[2]! : low[2]!];
          const point = moved(world, own ? moved(own, at) : at);
          for (let axis = 0; axis < 3; axis++) {
            box[0][axis] = Math.min(box[0][axis]!, point[axis]! * 1000);
            box[1][axis] = Math.max(box[1][axis]!, point[axis]! * 1000);
          }
        }
      }
    });
  }
  return [...boxes].map(([path, box]) => ({ path, box }));
}

/** Where copy `copy` of the shape at `node` stands in it, or undefined for a shape drawn once. Its numbers are as short as the 3D view keeps them. */
function copyPlace(node: Node, copy: number): mat4 | undefined {
  const copies = node.getExtension<InstancedMesh>(EXTMeshGPUInstancing.EXTENSION_NAME);
  if (!copies) return undefined;
  const row = <T extends number[]>(kind: string, none: T): T => (copies.getAttribute(kind)?.getElement(copy, []) as T | undefined) ?? none;
  return MathUtils.compose(row<vec3>("TRANSLATION", [0, 0, 0]), row<vec4>("ROTATION", [0, 0, 0, 1]), row<vec3>("SCALE", [1, 1, 1]), new Float32Array(16) as unknown as mat4);
}

/** Where `place` puts `point`. */
const moved = (place: mat4, [x, y, z]: vec3): vec3 => [0, 1, 2].map((axis) => place[axis]! * x + place[4 + axis]! * y + place[8 + axis]! * z + place[12 + axis]!) as vec3;

/**
 * `model` as the file of a shared machine: the same shapes, with every name taken out and each part's
 * path renamed. The parts `leaveOut` picks, by their path in the drawing, are taken out altogether,
 * also single copies of a shape that other parts share. It changes `model`.
 */
export async function modelForSharing(model: Document, rename: Rename, leaveOut: (path: string) => boolean = () => false): Promise<Uint8Array> {
  // Packs the numbers just as they are: the other way rounds them a second time.
  model.createExtension(EXTMeshoptCompression).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  takeOut(model, leaveOut);
  const root = model.getRoot();
  root.setExtras({});
  for (const thing of [...root.listScenes(), ...root.listNodes(), ...root.listMeshes(), ...root.listMeshes().flatMap((mesh) => mesh.listPrimitives()), ...root.listMaterials(), ...root.listAccessors(), ...root.listBuffers()]) {
    const paths = pathsOf(thing);
    thing.setName("").setExtras(paths.length > 0 ? { paths: paths.map(rename) } : {});
  }
  return (await packer()).writeBinary(model);
}

/** The paths of the parts a drawing draws, one for each copy, in order. */
const pathsOf = (thing: Property): string[] => pathsFrom(thing.getExtras());
/** The same, from what a model file notes beside the drawing. */
const pathsFrom = (extras: Record<string, unknown> | undefined): string[] => (Array.isArray(extras?.paths) ? extras.paths.map(String) : []);

/** Takes the parts `leaveOut` picks out of `model`, and then every shape and paint nothing uses any more. */
function takeOut(model: Document, leaveOut: (path: string) => boolean) {
  const root = model.getRoot();
  for (const node of root.listNodes()) {
    const paths = pathsOf(node);
    const stays = paths.flatMap((path, at) => (leaveOut(path) ? [] : [at]));
    if (stays.length === paths.length) continue;
    const copies = node.getExtension<InstancedMesh>(EXTMeshGPUInstancing.EXTENSION_NAME);
    if (stays.length === 0) {
      copies?.dispose();
      node.dispose();
      continue;
    }
    node.setExtras({ paths: stays.map((at) => paths[at]) });
    const staying = new Set(stays);
    for (const kind of copies?.listSemantics() ?? []) {
      const rows = copies!.getAttribute(kind)!;
      const long = rows.getElementSize();
      // A copy of the list: other drawings may stand by the same one.
      copies!.setAttribute(kind, rows.clone().setArray(rows.getArray()!.filter((_, at) => staying.has(Math.floor(at / long)))));
    }
  }
  /** Whether nothing but the file's own lists holds it. */
  const unused = (thing: Property) => thing.listParents().every((parent) => parent === root);
  for (const mesh of root.listMeshes().filter(unused)) {
    for (const primitive of mesh.listPrimitives()) primitive.dispose();
    mesh.dispose();
  }
  for (const thing of [...root.listAccessors(), ...root.listMaterials()].filter(unused)) thing.dispose();
}
