import { Document, Logger, type Property, WebIO } from "@gltf-transform/core";
import { EXTMeshGPUInstancing, EXTMeshoptCompression, type InstancedMesh, KHRMeshQuantization } from "@gltf-transform/extensions";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";
import type { Rename } from "./renamer.ts";

/**
 * The model file `bytes`, as Kinemate packed it, for a shared file: the same shapes, with every name
 * taken out and each part's path renamed. The parts `leaveOut` picks, by their path in the drawing,
 * are taken out altogether, also single copies of a shape that other parts share.
 */
export async function modelForSharing(bytes: Uint8Array, rename: Rename, leaveOut: (path: string) => boolean = () => false): Promise<Uint8Array> {
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
  const io = new WebIO()
    .setLogger(new Logger(Logger.Verbosity.SILENT))
    .registerExtensions([EXTMeshGPUInstancing, EXTMeshoptCompression, KHRMeshQuantization])
    .registerDependencies({ "meshopt.decoder": MeshoptDecoder, "meshopt.encoder": MeshoptEncoder });
  const model = await io.readBinary(bytes);
  // Packs the numbers just as they are: the other way rounds them a second time.
  model.createExtension(EXTMeshoptCompression).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  takeOut(model, leaveOut);
  const root = model.getRoot();
  root.setExtras({});
  for (const thing of [...root.listScenes(), ...root.listNodes(), ...root.listMeshes(), ...root.listMeshes().flatMap((mesh) => mesh.listPrimitives()), ...root.listMaterials(), ...root.listAccessors(), ...root.listBuffers()]) {
    const paths = pathsOf(thing);
    thing.setName("").setExtras(paths.length > 0 ? { paths: paths.map(rename) } : {});
  }
  return io.writeBinary(model);
}

/** The paths of the parts a drawing draws, one for each copy, in order. */
function pathsOf(thing: Property): string[] {
  const { paths } = thing.getExtras();
  return Array.isArray(paths) ? paths.map(String) : [];
}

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
