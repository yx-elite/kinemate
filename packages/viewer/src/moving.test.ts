import { BoxGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { createHiding } from "./hiding.ts";
import { boxOf, createMoving, placeOnce } from "./moving.ts";
import { indexParts } from "./part-index.ts";

/** A lift drawn at x = 1 in a machine that stands up in its holder: the drawing's Y is the holder's Z. */
function machine() {
  const holder = new Group();
  const model = new Group();
  const lift = new Mesh(new BoxGeometry(), new MeshStandardMaterial());
  lift.position.x = 1;
  lift.userData = { part: "Line/Lift:1" };
  model.add(lift);
  placeOnce(model);
  holder.add(model);
  holder.rotation.x = Math.PI / 2;
  const at = () => new Vector3().setFromMatrixPosition(lift.matrixWorld).toArray().map((value) => Math.round(value * 1000) / 1000 + 0);
  return { holder, model, parts: indexParts(model), at };
}
const up = [{ paths: ["Line/Lift:1"], pose: new Matrix4().makeTranslation(0, 2, 0) }];

describe("createMoving", () => {
  it("moves a part in the drawing's frame, tells its place at once, and puts it back", () => {
    const { model, parts, at } = machine();
    const moving = createMoving();
    moving.apply(model, parts, up, () => false);
    expect(at()).toEqual([1, 0, 2]);
    // Every move is from where the part was drawn, so the same move again changes nothing.
    moving.apply(model, parts, up, () => false);
    expect(at()).toEqual([1, 0, 2]);
    moving.apply(model, parts, [], () => false);
    expect(at()).toEqual([1, 0, 0]);
    expect(moving.moved).toBe(false);
  });

  it("follows the whole machine when it turns, also when only its own place was asked for meanwhile", () => {
    const { holder, model, parts, at } = machine();
    const moving = createMoving();
    moving.apply(model, parts, up, () => false);
    holder.rotation.x = 0;
    model.updateWorldMatrix(true, false);
    holder.updateMatrixWorld();
    expect(at()).toEqual([1, 2, 0]);
  });
});

/** A gripper drawn once at x = 1, in a hand that stands 2 metres up, and two pallets drawn as copies of one, at x = 4 and 6. */
function cell() {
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
    const { model, parts } = cell();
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
    const { model, parts } = cell();
    expect(boxOf(model, parts, ["Line/Gone"])).toBeUndefined();
  });
});
