import { BoxGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Raycaster, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { faceAt } from "./picking.ts";
import { pickedBy } from "./placement.ts";

const grey = new MeshStandardMaterial();

/** A ray straight down onto the floor plan at `x`, `y`. */
const downAt = (x: number, y: number) => new Raycaster(new Vector3(x, y, 10), new Vector3(0, 0, -1));

/** `mesh` alone in a model. */
const alone = (mesh: Mesh) => new Group().add(mesh);

/** What a click with `ray` on `model` picks as the floor of a machine drawn with Z up. */
const floorAt = (model: Group, ray: Raycaster) => {
  const face = faceAt(model, ray);
  return face && pickedBy("floor", face, { up: "z", front: "-y" });
};

describe("picking the floor", () => {
  it("gives the height of a level face in mm, also of a copy placed higher", () => {
    expect(floorAt(alone(new Mesh(new BoxGeometry(1, 1, 1), grey)), downAt(0, 0))).toEqual({ floor: 500 });
    const copies = new InstancedMesh(new BoxGeometry(1, 1, 1), grey, 1);
    copies.setMatrixAt(0, new Matrix4().makeTranslation(0, 0, 2));
    expect(floorAt(alone(copies), downAt(0, 0))).toEqual({ floor: 2500 });
  });

  it("says a face that leans more than a little isn't flat", () => {
    const leaning = new Mesh(new BoxGeometry(1, 1, 1), grey);
    leaning.rotation.x = (10 * Math.PI) / 180;
    expect(floorAt(alone(leaning), downAt(0, 0))).toBeNull();
  });

  it("finds a slanted face flat once its mesh is squeezed flat, as a compressed mesh can be", () => {
    const slanted = new BoxGeometry(1, 1, 1).rotateX(Math.PI / 4);
    const squeezed = new Mesh(slanted, grey);
    squeezed.scale.set(1, 1, 0.001);
    expect(floorAt(alone(squeezed), downAt(0, 0.1))).toMatchObject({ floor: expect.any(Number) });
  });

  it("gives nothing beside the machine", () => {
    expect(faceAt(alone(new Mesh(new BoxGeometry(1, 1, 1), grey)), downAt(5, 5))).toBeUndefined();
  });
});

describe("faceAt", () => {
  it("gives the normal of the face the ray meets, turned with its mesh, facing the ray", () => {
    const turned = new Mesh(new BoxGeometry(1, 1, 1), grey);
    turned.rotation.z = Math.PI / 2;
    const fromFront = new Raycaster(new Vector3(0, -10, 0), new Vector3(0, 1, 0));
    const { normal } = faceAt(alone(turned), fromFront)!;
    expect(normal.map((part) => Math.round(part) + 0)).toEqual([0, -1, 0]);
  });
});
