import { BoxGeometry, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial } from "three";
import { describe, expect, it, vi } from "vitest";
import { createMarks } from "./marks.ts";

// The mark's shading is drawn on a canvas. The tests run without a browser, so a canvas that draws
// nothing stands in.
vi.stubGlobal("document", { createElement: () => ({ getContext: () => ({ createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} }) }) });

const box = new BoxGeometry(1, 1, 1);
const grey = new MeshStandardMaterial();

describe("createMarks", () => {
  it("marks a part drawn once with its own shape, where it stands, and stays there", () => {
    const part = new Mesh(box, grey);
    part.position.set(1, 2, 3);
    part.updateWorldMatrix(true, false);
    const marks = createMarks();
    marks.show([{ mesh: part }]);

    expect(marks.shown).toBe(true);
    const [mark] = marks.group.children as Mesh[];
    expect(mark.geometry).toBe(box);
    expect(mark.matrix.equals(part.matrixWorld)).toBe(true);
    part.position.set(9, 9, 9);
    part.updateWorldMatrix(true, false);
    marks.group.updateMatrixWorld();
    expect(mark.matrixWorld.equals(new Matrix4().makeTranslation(1, 2, 3))).toBe(true);
  });

  it("marks only the chosen copies of a part drawn many times, in one drawing", () => {
    const parts = new InstancedMesh(box, grey, 3);
    [0, 2, 4].forEach((x, copy) => parts.setMatrixAt(copy, new Matrix4().makeTranslation(x, 0, 0)));
    parts.position.set(0, 0, 5);
    parts.updateWorldMatrix(true, false);
    const marks = createMarks();
    marks.show([
      { mesh: parts, copy: 0 },
      { mesh: parts, copy: 2 },
    ]);

    expect(marks.group.children).toHaveLength(1);
    const [mark] = marks.group.children as InstancedMesh[];
    expect(mark).toBeInstanceOf(InstancedMesh);
    expect(mark.count).toBe(2);
    expect(mark.matrix.equals(parts.matrixWorld)).toBe(true);
    const at = (copy: number) => mark.getMatrixAt(copy, new Matrix4());
    expect(at(0).equals(new Matrix4().makeTranslation(0, 0, 0))).toBe(true);
    expect(at(1).equals(new Matrix4().makeTranslation(4, 0, 0))).toBe(true);
  });

  it("marks nothing once shown nothing", () => {
    const marks = createMarks();
    marks.show([{ mesh: new Mesh(box, grey) }]);
    marks.show([]);

    expect(marks.shown).toBe(false);
    expect(marks.group.children).toHaveLength(0);
  });
});
