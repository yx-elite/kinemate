import { BoxGeometry, DoubleSide, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial } from "three";
import { describe, expect, it } from "vitest";
import { standingOf } from "./far-shapes.ts";
import { indexParts } from "./part-index.ts";
import { createShades } from "./shades.ts";

const box = new BoxGeometry(1, 1, 1);
const grey = new MeshStandardMaterial();
const TRIANGLES = box.getIndex()!.count;

/** A frame at x = 0 that stands still, and three pallets drawn as copies of one at x = 2, 4 and 6: the last one rides on a lift. */
function machine() {
  const model = new Group();
  const frame = new Mesh(box, grey);
  frame.userData = { paths: ["Line/Frame:1"] };
  const pallets = new InstancedMesh(box, grey, 3);
  pallets.userData = { paths: ["Line/Pallet:1", "Line/Pallet:2", "Line/Lift:1/Pallet:3"] };
  [2, 4, 6].forEach((x, copy) => pallets.setMatrixAt(copy, new Matrix4().makeTranslation(x, 0, 0)));
  model.add(frame, pallets);
  for (const mesh of [frame, pallets]) mesh.castShadow = true;
  const parts = indexParts(model);
  return { frame, pallets, parts, standing: standingOf(model, parts) };
}
const lift = new Map([["lift", ["Line/Lift:1"]]]);
const own = (mesh: Mesh) => mesh.geometry;
/** From where to where each shade reaches along X in its own frame, and how many boxes it is. */
const reach = (shades: ReturnType<typeof createShades>) =>
  shades.group.children.map((shade) => {
    const { geometry } = shade as Mesh;
    geometry.computeBoundingBox();
    return [geometry.boundingBox!.min.x, geometry.boundingBox!.max.x, geometry.getIndex()!.count / TRIANGLES];
  });

describe("createShades", () => {
  it("casts one shadow for what stands still and one for each group, in place of the parts' own", () => {
    const { frame, pallets, parts, standing } = machine();
    const shades = createShades();
    // The pallet on the lift went down and hid: its shade is still made as it was drawn.
    pallets.setMatrixAt(2, new Matrix4().makeScale(0, 0, 0));
    const making = shades.make(standing, parts, lift, [], own);
    making.next();
    expect([shades.group.children.length, frame.castShadow]).toEqual([0, true]);
    Array.from(making);
    expect(shades.group.children.length).toBe(2);
    expect([frame.castShadow, pallets.castShadow]).toEqual([false, false]);
    expect(reach(shades)).toEqual([
      [-0.5, 4.5, 3],
      [5.5, 6.5, 1],
    ]);
    shades.forget();
    expect([shades.group.children.length, frame.castShadow, pallets.castShadow]).toEqual([0, true, true]);
  });

  it("steps aside for a picture that hides other parts, also when it fails", () => {
    const { frame, parts, standing } = machine();
    const shades = createShades();
    Array.from(shades.make(standing, parts, lift, [], own));
    const casting = () => [frame.castShadow, shades.group.visible];
    expect(shades.aside(casting)).toEqual([true, false]);
    expect(casting()).toEqual([false, true]);
    expect(() => shades.aside(() => { throw new Error("no picture"); })).toThrow("no picture");
    expect(casting()).toEqual([false, true]);
  });

  it("casts from the faces each part casts from", () => {
    const { frame, parts, standing } = machine();
    frame.material = new MeshStandardMaterial({ side: DoubleSide });
    const shades = createShades();
    Array.from(shades.make(standing, parts, lift, [], own));
    expect(shades.group.children.map((shade) => ((shade as Mesh).material as MeshStandardMaterial).side)).toEqual([DoubleSide, grey.side, grey.side]);
  });

  it("leaves out the hidden parts, moves a group's shade with it and back home, and casts none while the group fades", () => {
    const { parts, standing } = machine();
    const shades = createShades();
    Array.from(shades.make(standing, parts, lift, ["Line/Pallet:1"], own));
    expect(reach(shades)[0]).toEqual([-0.5, 4.5, 2]);
    const [still, moving] = shades.group.children;
    const up = new Matrix4().makeTranslation(0, 0, 3);
    shades.place(new Map([["lift", { matrix: up, shown: 1 }]]));
    expect([still.matrix.equals(new Matrix4()), moving.matrix.equals(up), moving.visible]).toEqual([true, true, true]);
    shades.place(new Map([["lift", { matrix: up, shown: 0.4 }]]));
    expect([still.visible, moving.visible]).toEqual([true, false]);
    // A group with no pose stands where it was drawn, in full, such as when the cycle starts again.
    shades.place(new Map());
    expect([moving.matrix.equals(new Matrix4()), moving.visible]).toEqual([true, true]);
  });
});
