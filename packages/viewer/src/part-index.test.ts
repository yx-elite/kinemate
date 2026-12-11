import { BoxGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial } from "three";
import { describe, expect, it } from "vitest";
import { indexParts } from "./part-index.ts";

const box = new BoxGeometry();
const grey = new MeshStandardMaterial();

/** A small machine: one leg drawn once, one motor made of two meshes, three pallets drawn as copies of one, and a tray the packed file has once. */
function machine() {
  const model = new Group();
  const leg = new Mesh(box, grey);
  leg.userData = { part: "Line/Frame:1/Leg:1" };
  const motor = new Group();
  motor.userData = { part: "Line/Motor:1" };
  const [housing, shaft] = [new Mesh(box, grey), new Mesh(box, grey)];
  motor.add(housing, shaft);
  const pallets = new InstancedMesh(box, grey, 3);
  pallets.userData = { paths: ["Line/Pallet:1", "Line/Pallet:2", "Line/Station:1/Pallet:3"] };
  // The packed file names every drawing with a list of paths, also one that is drawn once.
  const tray = new Mesh(box, grey);
  tray.userData = { paths: ["Line/Tray:1"] };
  const unnamed = new Mesh(box, grey);
  model.add(leg, motor, pallets, tray, unnamed);
  return { model, leg, housing, shaft, pallets, tray, unnamed };
}

describe("indexParts", () => {
  it("finds the pieces of a part drawn once, also when it has several meshes", () => {
    const { model, leg, housing, shaft } = machine();
    const index = indexParts(model);
    expect(index.piecesOf("Line/Frame:1/Leg:1")).toEqual([{ mesh: leg }]);
    expect(index.piecesOf("Line/Motor:1")).toEqual([{ mesh: housing }, { mesh: shaft }]);
  });

  it("finds a part the packed file draws once, named by a list of one path", () => {
    const { model, tray } = machine();
    const index = indexParts(model);
    expect(index.piecesOf("Line/Tray:1")).toEqual([{ mesh: tray }]);
    expect(index.pathOf({ mesh: tray })).toBe("Line/Tray:1");
  });

  it("finds one copy of a part drawn many times", () => {
    const { model, pallets } = machine();
    expect(indexParts(model).piecesOf("Line/Pallet:2")).toEqual([{ mesh: pallets, copy: 1 }]);
  });

  it("finds every part under a sub-assembly, and nothing for a name that only starts the same", () => {
    const { model, leg, pallets } = machine();
    const index = indexParts(model);
    expect(index.piecesOf("Line/Frame:1")).toEqual([{ mesh: leg }]);
    expect(index.piecesOf("Line/Station:1")).toEqual([{ mesh: pallets, copy: 2 }]);
    expect(index.piecesOf("Line")).toHaveLength(7);
    expect(index.piecesOf("Line/Pallet")).toEqual([]);
    expect(index.piecesOf("Line/Nothing:1")).toEqual([]);
  });

  it("says which part a piece belongs to, and nothing for a mesh the model doesn't name", () => {
    const { model, shaft, pallets, unnamed } = machine();
    const index = indexParts(model);
    expect(index.pathOf({ mesh: shaft })).toBe("Line/Motor:1");
    expect(index.pathOf({ mesh: pallets, copy: 2 })).toBe("Line/Station:1/Pallet:3");
    expect(index.pathOf({ mesh: pallets })).toBeUndefined();
    expect(index.pathOf({ mesh: unnamed })).toBeUndefined();
  });

  it("measures each part by the longest side of its own box, with the scale it is drawn at, wherever it stands", () => {
    const { model, leg, pallets } = machine();
    leg.scale.set(1, 3, 1);
    leg.rotation.set(0, 0, Math.PI / 4);
    model.scale.setScalar(0.5);
    pallets.position.set(10, 0, 0);
    // Each copy has its own scale too, as a file in mm drawn in metres has.
    pallets.setMatrixAt(2, new Matrix4().makeScale(0.2, 0.2, 0.2));
    const sizes = indexParts(model).sizes();
    // Turned 45°, its box in the world would be wider; its own box is not.
    expect(sizes.get("Line/Frame:1/Leg:1")).toBeCloseTo(1.5);
    expect(sizes.get("Line/Motor:1")).toBeCloseTo(0.5);
    expect(sizes.get("Line/Station:1/Pallet:3")).toBeCloseTo(0.1);
    expect(sizes.has("Line")).toBe(false);
  });
});
