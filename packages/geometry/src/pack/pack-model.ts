import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { type Document, Logger, type mat4, type Mesh, NodeIO, type Primitive } from "@gltf-transform/core";
import { EXTMeshGPUInstancing } from "@gltf-transform/extensions";
import { cloneDocument, dedup, mergeDocuments, meshopt, prune, simplifyPrimitive, unpartition, weld } from "@gltf-transform/functions";
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";
import type { Packed } from "./packed.ts";
import { PACKED_EXTENSIONS } from "./read-model.ts";

/** The far-away version stays within this many metres of the real model, as the architecture says. */
const FAR_ERROR = 0.003;
/** A tiny part never loses more than this share of its size, so it never vanishes from far away. */
const FAR_MOST = 0.1;
/** STEP colours are paint. The worker's GLB leaves its colours fully metal, glTF's default. */
const PAINT = { metal: 0, rough: 0.6 };

/** One placed copy of a part: the triangles it draws, where, and its path in the tree. */
type Copy = { mesh: Mesh; matrix: mat4; path: string };

/**
 * Packs the raw GLBs the worker wrote into the two files the browser opens, in the order the
 * feasibility test found safe: stores identical pieces once, compresses, then shares repeated
 * parts. `model.glb` is the full model and `model-far.glb` a simpler copy, with the same parts in
 * the same order, for parts far from the camera.
 *
 * `raws` holds one GLB for a file read whole, and one per piece for a file read piece by piece.
 * They are joined one at a time, storing identical pieces once after each, so a copy read in two
 * pieces is still stored once and memory holds at most one raw GLB beside the joined model.
 *
 * Every drawing carries `extras.paths`: the tree path of each copy it draws, in order. A shared
 * drawing (EXT_mesh_gpu_instancing) draws one copy per path. `onStep` hears "far" when the
 * far-away version starts.
 *
 * The raw GLB must hold everything it draws. One that points at other files is refused, so no
 * other file on this computer ever ends up in a model that teammates can open.
 */
export async function packModel(raws: string[], out: string, onStep: (step: "far") => void = () => {}): Promise<Packed> {
  await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready]);
  // Quiet: the pack program's output is for its messages alone.
  const io = new NodeIO()
    .setLogger(new Logger(Logger.Verbosity.SILENT))
    .registerExtensions(PACKED_EXTENSIONS)
    .registerDependencies({ "meshopt.encoder": MeshoptEncoder, "meshopt.decoder": MeshoptDecoder });
  const doc = await readRaw(io, raws[0]);
  for (const raw of raws.slice(1)) {
    mergeDocuments(doc, await readRaw(io, raw));
    const [scene, ...others] = doc.getRoot().listScenes();
    for (const other of others) {
      for (const node of other.listChildren()) scene.addChild(node);
      other.dispose();
    }
    await doc.transform(unpartition(), prune(), dedup());
  }

  const far = cloneDocument(doc).setLogger(doc.getLogger());
  await finish(doc);
  onStep("far");
  await far.transform(weld());
  for (const mesh of far.getRoot().listMeshes()) for (const primitive of mesh.listPrimitives()) simplify(mesh, primitive);
  await finish(far);

  const model = await io.writeBinary(doc);
  const farModel = await io.writeBinary(far);
  await Promise.all([writeFile(path.join(out, "model.glb"), model), writeFile(path.join(out, "model-far.glb"), farModel)]);
  const counts = drawn(doc);
  return { format: 1, files: { model: model.byteLength, far: farModel.byteLength }, ...counts, farTriangles: drawn(far).triangles };
}

/** One raw GLB, as a flat list of drawn copies in plain paint, with identical pieces stored once. */
async function readRaw(io: NodeIO, raw: string): Promise<Document> {
  const doc = await io.readBinary(await readFile(raw));
  flattenParts(doc);
  for (const material of doc.getRoot().listMaterials()) material.setMetallicFactor(PAINT.metal).setRoughnessFactor(PAINT.rough);
  await doc.transform(prune(), dedup());
  return doc;
}

/**
 * Turns the document's tree into a flat list of drawn copies, each with its path from the
 * nearest node above it that has `extras.part`. Sub-assemblies and parts with no solid shape go.
 */
function flattenParts(doc: Document) {
  const copies: Copy[] = [];
  const root = doc.getRoot();
  for (const scene of root.listScenes()) {
    scene.traverse((node) => {
      const mesh = node.getMesh();
      if (!mesh) return;
      for (let at: typeof node | null = node; at; at = at.getParentNode()) {
        const part = (at.getExtras() as { part?: unknown }).part;
        if (typeof part === "string") return void copies.push({ mesh, matrix: node.getWorldMatrix(), path: part });
      }
    });
  }
  for (const node of root.listNodes()) node.dispose();
  const scene = root.listScenes()[0] ?? doc.createScene();
  for (const scene of root.listScenes().slice(1)) scene.dispose();
  root.setDefaultScene(scene);
  for (const { mesh, matrix, path } of copies) scene.addChild(doc.createNode().setMesh(mesh).setMatrix(matrix).setExtras({ paths: [path] }));
}

/** Compresses the document, then shares repeated parts. */
async function finish(doc: Document) {
  await doc.transform(meshopt({ encoder: MeshoptEncoder, level: "medium" }));
  share(doc);
  await doc.transform(prune());
}

/**
 * Draws every copy of one mesh with one shared drawing (EXT_mesh_gpu_instancing), with the
 * copies' paths in the order of its instances. glTF-Transform's own `instance` drops the paths,
 * so Kinemate does it here. A mirrored copy stays on its own: three.js would draw it inside out.
 */
function share(doc: Document) {
  const scene = doc.getRoot().getDefaultScene()!;
  const byMesh = new Map<Mesh, ReturnType<Document["createNode"]>[]>();
  for (const node of scene.listChildren()) {
    const mesh = node.getMesh();
    const [x, y, z] = node.getScale();
    if (!mesh || !(x * y * z > 0)) continue;
    const nodes = byMesh.get(mesh);
    if (nodes) nodes.push(node);
    else byMesh.set(mesh, [node]);
  }
  const extension = doc.createExtension(EXTMeshGPUInstancing);
  const buffer = doc.getRoot().listBuffers()[0];
  for (const [mesh, nodes] of byMesh) {
    if (nodes.length < 2) continue;
    const attribute = (type: "VEC3" | "VEC4", values: (node: (typeof nodes)[number]) => number[]) =>
      doc
        .createAccessor()
        .setType(type)
        .setArray(new Float32Array(nodes.flatMap(values)))
        .setBuffer(buffer);
    const batch = extension
      .createInstancedMesh()
      .setAttribute("TRANSLATION", attribute("VEC3", (node) => node.getTranslation()))
      .setAttribute("ROTATION", attribute("VEC4", (node) => node.getRotation()))
      .setAttribute("SCALE", attribute("VEC3", (node) => node.getScale()));
    const paths = nodes.flatMap((node) => (node.getExtras() as { paths: string[] }).paths);
    scene.addChild(doc.createNode().setMesh(mesh).setExtension("EXT_mesh_gpu_instancing", batch).setExtras({ paths }));
    for (const node of nodes) node.dispose();
  }
}

/** Simplifies one piece of a mesh within `FAR_ERROR`, and keeps it as it was if nothing would be left. */
function simplify(mesh: Mesh, primitive: Primitive) {
  const position = primitive.getAttribute("POSITION")!;
  const [min, max] = [position.getMin([]), position.getMax([])];
  const size = Math.max(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
  if (!(size > 0)) return;
  const simpler = simplifyPrimitive(primitive.clone(), { simplifier: MeshoptSimplifier, ratio: 0, error: Math.min(FAR_MOST, FAR_ERROR / size) });
  if ((simpler.getIndices()?.getCount() ?? 0) === 0) return void simpler.dispose();
  mesh.swap(primitive, simpler);
  primitive.dispose();
}

/** How many different parts the document draws, and how many triangles. */
function drawn(doc: Document): Omit<Packed, "format" | "files" | "farTriangles"> {
  const parts = new Set<string>();
  let triangles = 0;
  for (const node of doc.getRoot().getDefaultScene()!.listChildren()) {
    const { paths } = node.getExtras() as { paths: string[] };
    const pieces = node.getMesh()!.listPrimitives();
    for (const path of paths) parts.add(path);
    triangles += paths.length * pieces.reduce((sum, piece) => sum + (piece.getIndices()?.getCount() ?? 0) / 3, 0);
  }
  return { parts: parts.size, triangles };
}
