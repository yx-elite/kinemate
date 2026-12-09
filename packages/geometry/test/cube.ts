import type { Document, Mesh } from "@gltf-transform/core";

/** The eight corners of a 10 mm cube, in metres, and its twelve triangles. */
const CORNERS = [0, 0, 0, 0.01, 0, 0, 0.01, 0.01, 0, 0, 0.01, 0, 0, 0, 0.01, 0.01, 0, 0.01, 0.01, 0.01, 0.01, 0, 0.01, 0.01];
const FACES = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 3, 6, 2, 3, 7, 6, 0, 4, 7, 0, 7, 3, 1, 2, 6, 1, 6, 5];

/**
 * A new mesh of a 10 mm cube in `doc`, for tests. Each call makes its own, the way the worker's
 * glTF writer gives every placed copy its own mesh.
 */
export function cube(doc: Document): Mesh {
  const buffer = doc.getRoot().listBuffers()[0] ?? doc.createBuffer();
  const primitive = doc
    .createPrimitive()
    .setAttribute("POSITION", doc.createAccessor().setType("VEC3").setArray(new Float32Array(CORNERS)).setBuffer(buffer))
    .setIndices(doc.createAccessor().setType("SCALAR").setArray(new Uint16Array(FACES)).setBuffer(buffer));
  return doc.createMesh().addPrimitive(primitive);
}
