import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Document, MathUtils, type mat4, NodeIO, type vec3, type vec4 } from "@gltf-transform/core";
import { afterAll, beforeAll, expect, test } from "vitest";
import { packModel } from "./pack-model.ts";
import { drawnCopies, multiply, place, readModel } from "./read-model.ts";

// A raw GLB like the worker's: a tree of nodes in metres, with `extras.part` on each placed part.
// Six copies of a 10 mm cube, one of them mirrored, a part drawn as two unnamed pieces, and a
// surface that is no part, which the pack step leaves out.
const CUBE = [0, 0, 0, 0.01, 0, 0, 0.01, 0.01, 0, 0, 0.01, 0, 0, 0, 0.01, 0.01, 0, 0.01, 0.01, 0.01, 0.01, 0, 0.01, 0.01];
const FACES = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 3, 6, 2, 3, 7, 6, 0, 4, 7, 0, 7, 3, 1, 2, 6, 1, 6, 5];
const TURNED: vec4 = [0, Math.SQRT1_2, 0, Math.SQRT1_2];
const PLACES: Record<string, { at: vec3; turn?: vec4; scale?: vec3; parent?: vec3 }> = {
  "Line/Bolt:1": { at: [0, 0, 0] },
  "Line/Bolt:2": { at: [1.2345, 0, 0] },
  "Line/Bolt:3": { at: [0, 0.5, -2], turn: TURNED },
  "Line/Frame:1/Bolt:1": { at: [0.25, 0, 0], parent: [3, 0, 0] },
  "Line/Frame:2/Bolt:1": { at: [0.25, 0, 0], parent: [3, 0, 1], turn: TURNED },
  "Line/Bolt:4 (mirrored)": { at: [0, 0, 4], scale: [-1, 1, 1] },
};
const PIECES: vec3[] = [
  [0, 0, -3],
  [0.02, 0, -3],
];

let folder: string;
let model: Document;
let far: Document;
let packed: Awaited<ReturnType<typeof packModel>>;

beforeAll(async () => {
  folder = await mkdtemp(path.join(os.tmpdir(), "km-pack-"));
  await writeFile(path.join(folder, "raw.glb"), await new NodeIO().writeBinary(rawModel()));
  packed = await packModel(path.join(folder, "raw.glb"), folder);
  [model, far] = await Promise.all(["model.glb", "model-far.glb"].map(async (file) => readModel(await readFile(path.join(folder, file)))));
});
afterAll(() => rm(folder, { recursive: true, force: true }));

function rawModel(): Document {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const cube = () =>
    doc.createMesh().addPrimitive(
      doc
        .createPrimitive()
        .setAttribute("POSITION", doc.createAccessor().setType("VEC3").setArray(new Float32Array(CUBE)).setBuffer(buffer))
        .setIndices(doc.createAccessor().setType("SCALAR").setArray(new Uint16Array(FACES)).setBuffer(buffer)),
    );
  const top = doc.createNode("Line");
  doc.createScene().addChild(top);
  // The writer gives every copy its own mesh: the pack step finds that they are the same.
  for (const [part, { at, turn, scale, parent }] of Object.entries(PLACES)) {
    const node = doc.createNode().setMesh(cube()).setTranslation(at).setExtras({ part });
    if (turn) node.setRotation(turn);
    if (scale) node.setScale(scale);
    top.addChild(parent ? doc.createNode("Frame").setTranslation(parent).addChild(node) : node);
  }
  const pieces = doc.createNode("Wall plug").setExtras({ part: "Line/Wall plug:1" });
  for (const at of PIECES) pieces.addChild(doc.createNode("=>[0:1:1:9]").setMesh(cube()).setTranslation(at));
  top.addChild(pieces).addChild(doc.createNode("Sketch").setMesh(cube()).setTranslation([9, 9, 9]));
  return doc;
}

function expected(path: string): number[] {
  const { at, turn = [0, 0, 0, 1], scale = [1, 1, 1], parent = [0, 0, 0] } = PLACES[path];
  const local = MathUtils.compose(at, turn, scale, [] as unknown as mat4);
  // The cube's far corner, (10, 10, 10) mm in its own coordinates.
  return place(multiply(MathUtils.compose(parent, [0, 0, 0, 1], [1, 1, 1], [] as unknown as mat4), local), [0.01, 0.01, 0.01]);
}

/** The cube's far corner as the packed file draws it, in metres. */
function storedCorner(doc: Document, path: string): number[] {
  const copy = drawnCopies(doc).find((candidate) => candidate.path === path)!;
  const position = copy.mesh.listPrimitives()[0].getAttribute("POSITION")!;
  const values = Array.from({ length: position.getCount() }, (_, i) => position.getElement(i, []));
  const far = values.reduce((best, value) => (value[0] + value[1] + value[2] > best[0] + best[1] + best[2] ? value : best));
  return place(copy.matrix, far);
}

test("every copy keeps its part path, and the surface that is no part is left out", () => {
  const paths = drawnCopies(model).map((copy) => copy.path);
  expect([...new Set(paths)].sort()).toEqual([...Object.keys(PLACES), "Line/Wall plug:1"].sort());
  expect(paths.filter((path) => path === "Line/Wall plug:1")).toHaveLength(PIECES.length);
  expect(packed.parts).toBe(Object.keys(PLACES).length + 1);
});

test("every copy stays in its place within 0.01 mm", () => {
  for (const path of Object.keys(PLACES)) {
    const found = storedCorner(model, path);
    expect(Math.hypot(...found.map((value, i) => value - expected(path)[i]))).toBeLessThan(0.00001);
  }
});

test("repeated copies share one drawing, and a mirrored copy is drawn on its own", () => {
  const drawings = model.getRoot().getDefaultScene()!.listChildren();
  const shared = drawings.filter((node) => node.getExtension("EXT_mesh_gpu_instancing"));
  expect(shared).toHaveLength(1);
  expect((shared[0].getExtras() as { paths: string[] }).paths).toHaveLength(Object.keys(PLACES).length - 1 + PIECES.length);
  expect(drawings.find((node) => (node.getExtras() as { paths: string[] }).paths.includes("Line/Bolt:4 (mirrored)"))?.getExtension("EXT_mesh_gpu_instancing")).toBeNull();
  expect(model.getRoot().listMeshes()).toHaveLength(1);
  expect(packed.drawings).toBe(2);
});

test("a raw GLB that points at another file on this computer is refused, so that file never ends up in the model", async () => {
  const secret = path.join(folder, "secret.txt");
  await writeFile(secret, "the builder's private notes");
  const raw = path.join(folder, "pointing.glb");
  await writeFile(raw, await pointingAt(secret));
  const out = path.join(folder, "pointing");
  await mkdir(out);
  await expect(packModel(raw, out)).rejects.toThrow(/external/);
  expect(await readdir(out)).toEqual([]);
});

test("the pack program refuses a request that isn't a pack request, and writes nothing", async () => {
  const job = path.join(folder, "scan-job");
  await mkdir(job);
  const scan = { format: 1, job: "scan", step: path.join(folder, "a.step"), out: job, sha256: "0".repeat(64), recipe: 1 };
  await writeFile(path.join(job, "request.json"), JSON.stringify({ ...scan, raw: path.join(folder, "raw.glb") }));
  const ran = spawnSync(process.execPath, [path.join(import.meta.dirname, "main.ts"), job], { encoding: "utf8" });
  expect(ran.status).not.toBe(0);
  expect(ran.stdout).not.toContain('"done"');
  expect(await readdir(job)).toEqual(["request.json"]);
});

/** The raw model painted with an image from the file `image`, as only a changed raw GLB would be: the worker never writes images. */
async function pointingAt(image: string): Promise<Uint8Array> {
  const doc = rawModel();
  const paint = doc.createMaterial().setBaseColorTexture(doc.createTexture().setMimeType("image/png").setImage(new Uint8Array(8)));
  for (const mesh of doc.getRoot().listMeshes()) for (const primitive of mesh.listPrimitives()) primitive.setMaterial(paint);
  const glb = Buffer.from(await new NodeIO().writeBinary(doc));
  const length = glb.readUInt32LE(12);
  const json = { ...JSON.parse(glb.subarray(20, 20 + length).toString()), images: [{ uri: image, mimeType: "image/png" }] };
  const bytes = Buffer.from(JSON.stringify(json));
  const text = Buffer.concat([bytes, Buffer.alloc(-bytes.length & 3, " ")]);
  const rest = glb.subarray(20 + length);
  const head = Buffer.alloc(20);
  [0x46546c67, 2, 20 + text.length + rest.length, text.length, 0x4e4f534a].forEach((value, i) => head.writeUInt32LE(value, i * 4));
  return Buffer.concat([head, text, rest]);
}

test("the far-away version has the same copies in the same order, and never more triangles", () => {
  expect(drawnCopies(far).map((copy) => copy.path)).toEqual(drawnCopies(model).map((copy) => copy.path));
  expect(packed.farTriangles).toBeLessThanOrEqual(packed.triangles);
  expect(packed.triangles).toBe(12 * (Object.keys(PLACES).length + PIECES.length));
});
