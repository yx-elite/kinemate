import { BoxGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { fliesPast } from "./fly-past.ts";
import { placedIn } from "./placed.ts";

const grey = new MeshStandardMaterial();
const up = new Vector3(0, 0, 1);
const none = () => false;

/** A machine at the origin, and a thin post 8 m in front of it, drawn as the second of two copies. */
function machine() {
  const model = new Group();
  const body = new Mesh(new BoxGeometry(1, 1, 1), grey);
  const posts = new InstancedMesh(new BoxGeometry(0.05, 0.05, 4), grey, 2);
  posts.setMatrixAt(0, new Matrix4().makeTranslation(30, 0, 0));
  posts.setMatrixAt(1, new Matrix4().makeTranslation(0, -8, 0));
  model.add(body, posts);
  model.updateWorldMatrix(true, true);
  return { model, posts };
}

/** A camera that goes sideways past the machine from 10 m away, or from `away`. */
const sideways = (away = 10) => Array.from({ length: 21 }, (_, n) => ({ position: new Vector3(n - 10, -away, 0), target: new Vector3(n - 10, 0, 0) }));

describe("fliesPast", () => {
  it("finds a thin post that sweeps across the picture, and not one far from the camera or behind it", () => {
    const { model } = machine();
    expect(fliesPast(placedIn(model, none), sideways(), up)).toBe(true);
    expect(fliesPast(placedIn(model, none), sideways(20), up)).toBe(false);
    expect(fliesPast(placedIn(model, none), sideways(7), up)).toBe(false);
  });

  it("finds a part the camera goes through", () => {
    const { model } = machine();
    const through = [5, 3, 1, 0].map((x) => ({ position: new Vector3(x, 0, 0), target: new Vector3(x - 2, 0, 0) }));
    expect(fliesPast(placedIn(model, none), through, up)).toBe(true);
  });

  it("never counts a hidden piece", () => {
    const { model, posts } = machine();
    expect(fliesPast(placedIn(model, ({ mesh, copy }) => mesh === posts && copy === 1), sideways(), up)).toBe(false);
  });
});
