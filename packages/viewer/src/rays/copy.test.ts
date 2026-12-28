import { BoxGeometry, BufferGeometry, Mesh, MeshBasicMaterial, MeshMatcapMaterial, type MeshStandardMaterial } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { expect, it } from "vitest";
import { createCopier, isTimber } from "./copy.ts";

it("takes a brown plank or a pallet for wood, and a brown box for cardboard", () => {
  expect(isTimber(new BoxGeometry(1.2, 0.1, 0.02))).toBe(true);
  expect(isTimber(new BoxGeometry(0.4, 0.3, 0.3))).toBe(false);
  // Three boards on a square, with gaps between them.
  const boards = [-0.4, 0, 0.4].map((x) => new BoxGeometry(0.2, 1, 0.1).translate(x, 0, 0));
  expect(isTimber(mergeGeometries(boards) as BufferGeometry)).toBe(true);
});

it("updates matrices in place when only transforms change, and rebuilds when topology or glass changes", async () => {
  const copier = createCopier();
  try {
    // A plain colour needs none of the surface pictures of `ready()`, which take seconds to paint.
    const part = new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial({ color: 0x3366aa }));
    part.updateMatrixWorld(true);
    const first = await copier.sync([part], () => false);
    expect(first.rebuilt).toBe(true);
    expect(first.meshes).toHaveLength(1);

    part.position.set(2, 0, 0);
    part.updateMatrixWorld(true);
    const moved = await copier.sync([part], () => false);
    expect(moved.rebuilt).toBe(false);
    expect(moved.meshes[0]).toBe(first.meshes[0]);
    expect(moved.meshes[0]!.matrix.elements[12]).toBeCloseTo(2);

    const glassMat = new MeshMatcapMaterial();
    glassMat.userData.kmGlass = { value: 0.5 };
    const guard = new Mesh(new BoxGeometry(0.5, 0.5, 0.5), glassMat);
    guard.updateMatrixWorld(true);
    const withGlass = await copier.sync([part, guard], () => false);
    expect(withGlass.rebuilt).toBe(true);
    expect(withGlass.meshes).toHaveLength(2);
    expect((withGlass.meshes[1] as Mesh & { visibleToShadowRays?: boolean }).visibleToShadowRays).toBe(false);
    expect((withGlass.meshes[1]!.material as MeshStandardMaterial).opacity).toBeCloseTo(0.09);

    glassMat.userData.kmGlass.value = 0.9;
    const faded = await copier.sync([part, guard], () => false);
    expect(faded.rebuilt).toBe(false);
    expect(faded.materialsChanged).toBe(true);
    expect((faded.meshes[1]!.material as MeshStandardMaterial).opacity).toBeCloseTo(0.162);
  } finally {
    copier.dispose();
  }
});
