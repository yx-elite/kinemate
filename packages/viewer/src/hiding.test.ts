import { BoxGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Raycaster, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { createHiding } from "./hiding.ts";
import { indexParts } from "./part-index.ts";
import { pick } from "./picking.ts";

const box = new BoxGeometry(1, 1, 1);
const grey = new MeshStandardMaterial();

/** A row of parts along X: a cover at x = 0 drawn once, in front of three pallets drawn as copies of one, at x = 0, 2 and 4. */
function machine() {
  const model = new Group();
  const cover = new Mesh(box, grey);
  cover.userData = { part: "Line/Cover:1" };
  cover.position.set(0, 0, 2);
  const pallets = new InstancedMesh(box, grey, 3);
  pallets.userData = { paths: ["Line/Station:1/Pallet:1", "Line/Station:1/Pallet:2", "Line/Pallet:3"] };
  [0, 2, 4].forEach((x, copy) => pallets.setMatrixAt(copy, new Matrix4().makeTranslation(x, 0, 0)));
  model.add(cover, pallets);
  model.updateWorldMatrix(true, true);
  return { model, cover, pallets, parts: indexParts(model) };
}

/** What a click straight down the Z axis at `x` selects, from in front of the cover. */
const clickAt = (model: Group, parts: ReturnType<typeof indexParts>, hides: Parameters<typeof pick>[3], x: number) =>
  pick(model, parts, new Raycaster(new Vector3(x, 0, 10), new Vector3(0, 0, -1)), hides);

describe("createHiding", () => {
  it("switches off a part drawn once, and a click goes through it to the part behind", () => {
    const { model, cover, parts } = machine();
    const hiding = createHiding();
    expect(clickAt(model, parts, hiding.hides, 0)).toBe("Line/Cover:1");
    expect(hiding.apply(parts, ["Line/Cover:1"])).toBe(1);
    expect(cover.visible).toBe(false);
    expect(clickAt(model, parts, hiding.hides, 0)).toBe("Line/Station:1/Pallet:1");
  });

  it("hides one copy of a part drawn many times, and keeps the others drawn by the same mesh", () => {
    const { model, pallets, parts } = machine();
    const hiding = createHiding();
    hiding.apply(parts, ["Line/Station:1/Pallet:2"]);
    expect(pallets.visible).toBe(true);
    // The hidden copy shrinks to nothing where it stood.
    const shrunk = new Vector3().setFromMatrixScale(pallets.getMatrixAt(1, new Matrix4()));
    expect(shrunk.length()).toBe(0);
    expect(clickAt(model, parts, hiding.hides, 2)).toBeUndefined();
    expect(clickAt(model, parts, hiding.hides, 4)).toBe("Line/Pallet:3");
    // Its own place is still known, for framing.
    expect(new Vector3().setFromMatrixPosition(hiding.placeOf(pallets, 1, new Matrix4())).x).toBe(2);
  });

  it("hides every part inside a hidden sub-assembly", () => {
    const { model, parts } = machine();
    const hiding = createHiding();
    expect(hiding.apply(parts, ["Line/Station:1"])).toBe(2);
    expect(clickAt(model, parts, hiding.hides, 2)).toBeUndefined();
    expect(clickAt(model, parts, hiding.hides, 4)).toBe("Line/Pallet:3");
  });

  it("shows a part again once it leaves the list, in its own place", () => {
    const { model, cover, pallets, parts } = machine();
    const hiding = createHiding();
    hiding.apply(parts, ["Line/Cover:1", "Line/Station:1"]);
    expect(hiding.apply(parts, [])).toBe(0);
    expect(cover.visible).toBe(true);
    expect(pallets.getMatrixAt(1, new Matrix4()).equals(new Matrix4().makeTranslation(2, 0, 0))).toBe(true);
    expect(clickAt(model, parts, hiding.hides, 0)).toBe("Line/Cover:1");
    expect(clickAt(model, parts, hiding.hides, 2)).toBe("Line/Station:1/Pallet:2");
  });

  it("counts a piece once when it is hidden twice over", () => {
    const { parts } = machine();
    expect(createHiding().apply(parts, ["Line/Station:1", "Line/Station:1/Pallet:1", "Line/Cover:1"])).toBe(3);
  });
});
