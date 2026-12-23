import { BoxGeometry, Group, Matrix4, Mesh, MeshStandardMaterial, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { createMoving, placeOnce } from "./moving.ts";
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
