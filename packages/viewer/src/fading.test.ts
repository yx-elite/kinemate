import { BoxGeometry, Group, InstancedMesh, type Material, Matrix4, type Mesh, MeshStandardMaterial, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { createFading } from "./fading.ts";
import { createHiding } from "./hiding.ts";
import { indexParts } from "./part-index.ts";

/** Two pallets drawn as copies of one plate, one at x = 0 and one at x = 2, in a model moved 10 m along Y. */
function line() {
  const model = new Group();
  model.position.y = 10;
  const plate = new MeshStandardMaterial();
  const pallets = new InstancedMesh(new BoxGeometry(1, 1, 0.1), plate, 2);
  pallets.userData = { paths: ["Line/Pallet:1/Plate", "Line/Pallet:2/Plate"] };
  pallets.setMatrixAt(1, new Matrix4().makeTranslation(2, 0, 0));
  model.add(pallets);
  model.updateWorldMatrix(true, true);
  return { model, pallets, plate, parts: indexParts(model) };
}

/** The meshes `group` draws in colour, those whose every parent shows: not those that only lay down depth. */
function drawn(group: Group): Mesh[] {
  const found: Mesh[] = [];
  group.updateMatrixWorld(true);
  group.traverseVisible((object) => {
    if ((object as Mesh).isMesh && ((object as Mesh).material as Material).colorWrite) found.push(object as Mesh);
  });
  return found;
}

/** Where copy `copy` of `mesh` stands in the world. */
const placeOf = (mesh: InstancedMesh, copy: number) => new Vector3().setFromMatrixPosition(mesh.getMatrixAt(copy, new Matrix4()).premultiply(mesh.matrixWorld));

/** How much of what `material` draws shows, as its shader would be told. */
function fadeOf(material: Material): number {
  const shader = { uniforms: {} as Record<string, { value: number }>, vertexShader: "", fragmentShader: "#include <premultiplied_alpha_fragment>" };
  material.onBeforeCompile(shader as never, undefined as never);
  return shader.uniforms.kmFade.value;
}

describe("createFading", () => {
  it("draws only the fading pallet, whole and where it stands, see-through and its shadow faint by how much of it shows", () => {
    const { model, pallets, plate, parts } = line();
    const hiding = createHiding();
    const fading = createFading();
    const away = new Matrix4().makeTranslation(0, 0, 3);
    pallets.setMatrixAt(0, away);
    fading.show(model, [{ id: "pallet-1", pieces: parts.piecesOf("Line/Pallet:1"), pose: away }]);
    hiding.apply(parts, ["Line/Pallet:1"]);
    fading.place(model, new Map([["pallet-1", { matrix: away, shown: 0.5 }]]));

    const [ghost, ...more] = drawn(fading.group) as InstancedMesh[];
    expect(more).toHaveLength(0);
    expect(ghost.count).toBe(1);
    expect(ghost.geometry).toBe(pallets.geometry);
    // Full size, where the pallet stands: 3 m up, in the model 10 m along Y.
    expect(placeOf(ghost, 0).toArray()).toEqual([0, 10, 3]);
    expect(new Vector3().setFromMatrixScale(ghost.getMatrixAt(0, new Matrix4())).toArray()).toEqual([1, 1, 1]);
    const material = ghost.material as Material;
    expect(material.transparent).toBe(true);
    expect(fadeOf(material)).toBe(0.5);
    // Its shadow is as faint as it is.
    expect(ghost.castShadow).toBe(true);
    expect(fadeOf(ghost.customDepthMaterial!)).toBe(0.5);
    // The other pallet keeps its place and its own material, which stays solid.
    expect(placeOf(pallets, 1).toArray()).toEqual([2, 10, 0]);
    expect(pallets.material).toBe(plate);
    expect(plate.transparent).toBe(false);
  });

  it("follows the pallet as it moves, draws nothing once none of it shows, and makes no new material when it fades again", () => {
    const { model, parts } = line();
    const fading = createFading();
    const pieces = parts.piecesOf("Line/Pallet:1");
    fading.show(model, [{ id: "pallet-1", pieces, pose: new Matrix4() }]);
    fading.place(model, new Map([["pallet-1", { matrix: new Matrix4().makeTranslation(1, 0, 0), shown: 0.2 }]]));
    const [ghost] = drawn(fading.group) as InstancedMesh[];
    expect(placeOf(ghost, 0).toArray()).toEqual([1, 10, 0]);
    const material = ghost.material;

    fading.place(model, new Map([["pallet-1", { matrix: new Matrix4(), shown: 0 }]]));
    expect(drawn(fading.group)).toHaveLength(0);

    fading.show(model, []);
    expect(drawn(fading.group)).toHaveLength(0);
    fading.show(model, [{ id: "pallet-1", pieces, pose: new Matrix4() }]);
    fading.place(model, new Map([["pallet-1", { matrix: new Matrix4(), shown: 0.7 }]]));
    const [again] = drawn(fading.group);
    expect(again.material).toBe(material);
    expect(fadeOf(again.material as Material)).toBe(0.7);
  });
});
