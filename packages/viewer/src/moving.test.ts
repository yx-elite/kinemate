import { BoxGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial } from "three";
import { describe, expect, it } from "vitest";
import { createHiding } from "./hiding.ts";
import { boxOf, createMoving } from "./moving.ts";
import { indexParts } from "./part-index.ts";

/** A gripper drawn once at x = 1, in a hand that stands 2 metres up, and two pallets drawn as copies of one, at x = 4 and 6. */
function machine() {
  const [box, grey] = [new BoxGeometry(1, 1, 1), new MeshStandardMaterial()];
  const gripper = new Mesh(box, grey);
  gripper.userData = { part: "Line/Gripper" };
  gripper.position.set(1, 0, 0);
  const hand = new Group().add(gripper);
  hand.position.set(0, 0, 2);
  const pallets = new InstancedMesh(box, grey, 2);
  pallets.userData = { paths: ["Line/Pallet:1", "Line/Pallet:2"] };
  [4, 6].forEach((x, copy) => pallets.setMatrixAt(copy, new Matrix4().makeTranslation(x, 0, 0)));
  const model = new Group().add(hand, pallets);
  model.updateWorldMatrix(true, true);
  return { model, parts: indexParts(model) };
}

describe("the box around parts as drawn", () => {
  it("stays the same while the cycle moves them, for a part drawn once and for a copy, hidden or not", () => {
    const { model, parts } = machine();
    const [moving, hiding] = [createMoving(), createHiding()];
    const paths = ["Line/Gripper", "Line/Pallet:2"];
    const boxes = () => paths.map((path) => boxOf(model, parts, [path], moving.drawnAt));
    const drawn = boxes();
    expect(drawn).toEqual([[[500, -500, 1500], [1500, 500, 2500]], [[5500, -500, -500], [6500, 500, 500]]]);
    moving.apply(model, parts, [{ paths, pose: new Matrix4().makeTranslation(0, 3, 0) }], hiding.hides);
    expect(boxOf(model, parts, ["Line/Gripper"])![0][1]).toBeCloseTo(2500);
    expect(boxes()).toEqual(drawn);
    hiding.apply(parts, paths);
    expect(boxes()).toEqual(drawn);
  });

  it("is none for a part the machine doesn't have", () => {
    const { model, parts } = machine();
    expect(boxOf(model, parts, ["Line/Gone"])).toBeUndefined();
  });
});
