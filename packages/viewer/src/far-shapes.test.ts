import { BoxGeometry, type BufferGeometry, CylinderGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, PerspectiveCamera, SphereGeometry, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { createFarShapes, standingOf } from "./far-shapes.ts";
import { indexParts } from "./part-index.ts";

const grey = new MeshStandardMaterial();
const PICTURE = 1000;

/** A ball drawn once at the middle, and two rollers drawn as copies of one, at x = 0 and x = 100. `move` is the frame the file packed its shapes in. */
function machine(ball: BufferGeometry, roller: BufferGeometry, move = new Matrix4()) {
  const model = new Group();
  const one = new Mesh(ball.clone().applyMatrix4(move.clone().invert()), grey);
  one.applyMatrix4(move);
  one.userData = { paths: ["Line/Ball:1"] };
  const many = new InstancedMesh(roller, grey, 2);
  many.userData = { paths: ["Line/Roller:1", "Line/Roller:2"] };
  [0, 100].forEach((x, copy) => many.setMatrixAt(copy, new Matrix4().makeTranslation(x, 0, 0)));
  model.add(one, many);
  return { one, many, standing: standingOf(model, indexParts(model)) };
}
const real = () => machine(new SphereGeometry(0.5, 48, 24), new CylinderGeometry(0.05, 0.05, 1, 48));
/** The same machine as the far file has it: fewer triangles, packed in another frame. */
const far = (roller: BufferGeometry = new CylinderGeometry(0.05, 0.05, 1, 12)) => machine(new SphereGeometry(0.5, 16, 8), roller, new Matrix4().makeScale(2, 2, 2).setPosition(3, 0, 0));

const cameraAt = (x: number, y: number, z: number) => {
  const camera = new PerspectiveCamera(35, 1);
  camera.position.set(x, y, z);
  camera.updateMatrixWorld();
  return camera;
};
/** Which meshes wear another shape than their own while a picture is drawn from `camera`. */
function worn(shapes: ReturnType<typeof createFarShapes>, camera: PerspectiveCamera, meshes: Mesh[]) {
  const own = meshes.map((mesh) => mesh.geometry);
  let other: boolean[] = [];
  shapes.draw(camera, PICTURE, () => (other = meshes.map((mesh, at) => mesh.geometry !== own[at])));
  expect(meshes.map((mesh) => mesh.geometry)).toEqual(own);
  return other;
}

describe("createFarShapes", () => {
  it("draws what is far away in its lighter shape, and what is near in its own", () => {
    const { one, many, standing } = real();
    const shapes = createFarShapes();
    shapes.pair(far().standing, standing);
    expect(worn(shapes, cameraAt(0, 0, 50), [one, many])).toEqual([true, true]);
    expect(worn(shapes, cameraAt(0, 0, 2), [one, many])).toEqual([false, false]);
    // One near copy is enough to draw them all as they are.
    expect(worn(shapes, cameraAt(100, 0, 2), [one, many])).toEqual([true, false]);
  });

  it("moves a far shape into the real one's frame, so it stands in the same place", () => {
    const { one, standing } = real();
    const shapes = createFarShapes();
    shapes.pair(far().standing, standing);
    const light = shapes.lightest(one);
    expect(light).not.toBe(one.geometry);
    light.boundingBox = null;
    light.computeBoundingBox();
    expect(light.boundingBox!.getCenter(new Vector3()).length()).toBeCloseTo(0, 5);
    expect(light.boundingBox!.getSize(new Vector3()).y).toBeCloseTo(1, 5);
  });

  it("keeps the real shape of a thin wire that went flat, of the selected part, and of parts the two files draw differently", () => {
    const { one, many, standing } = real();
    const shapes = createFarShapes();
    shapes.pair(far(new BoxGeometry(0.05, 1, 0.0001)).standing, standing);
    expect(worn(shapes, cameraAt(0, 0, 50), [one, many])).toEqual([true, false]);
    shapes.keep([one]);
    expect(worn(shapes, cameraAt(0, 0, 50), [one, many])).toEqual([false, false]);
    shapes.forget();
    expect(shapes.lightest(one)).toBe(one.geometry);
  });
});
