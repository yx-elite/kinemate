import { BoxGeometry, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, OrthographicCamera, Vector3 } from "three";
import { describe, expect, it, vi } from "vitest";
import type { PartIndex, Piece } from "./part-index.ts";

// Tests run without a browser: a plain object stands in for each element the pins make.
type Made = { style: Record<string, string>; children: Made[]; textContent: string };
const made = (): Made & Record<string, unknown> => {
  const element: Made & Record<string, unknown> = { style: {}, dataset: {}, children: [], textContent: "", setAttribute() {}, remove() {} };
  element.append = (...more: Made[]) => void element.children.push(...more);
  element.replaceChildren = (...more: Made[]) => void (element.children = more);
  return element;
};
vi.stubGlobal("document", { createElement: made });
const { createLabels, createPins } = await import("./pins.ts");

const box = new BoxGeometry(2, 2, 2);
const grey = new MeshStandardMaterial();
const UP = new Vector3(0, 0, 1);
const indexOf = (pieces: Record<string, Piece[]>) => ({ piecesOf: (path: string) => pieces[path] ?? [] }) as unknown as PartIndex;
/** Looks straight down on a square 100 wide, drawn 100 pixels wide: one pixel is one unit, x to the right and y up. */
const above = () => {
  const camera = new OrthographicCamera(-50, 50, 50, -50, 1, 200);
  camera.position.set(0, 0, 100);
  camera.updateMatrixWorld();
  return camera;
};
const drawn = (pins: { layer: HTMLElement }) => (pins.layer as unknown as Made).children.map((pin) => (pin.style.visibility === "visible" ? pin.style.transform : "hidden"));

describe("createPins", () => {
  it("stands a pin with its foot on top of its part, one copy of many too, and follows it when it moves", () => {
    const part = new Mesh(box, grey);
    part.position.set(10, 0, 0);
    const copies = new InstancedMesh(box, grey, 2);
    copies.setMatrixAt(0, new Matrix4().makeTranslation(0, 0, 0));
    copies.setMatrixAt(1, new Matrix4().makeTranslation(0, 20, 0));
    const parts = indexOf({ "/a": [{ mesh: part }], "/b:2": [{ mesh: copies, copy: 1 }] });
    const pins = createPins();
    pins.show([{ n: 1, paths: ["/a"] }, { n: 2, paths: ["/b:2"], lit: true }]);
    pins.place(part, parts, () => false, UP);
    pins.draw(above(), 100, 100);
    // The foot is the middle of the pin's 20 pixels and the bottom of its 29.
    expect(drawn(pins)).toEqual(["translate(50px, 21px)", "translate(40px, 1px)"]);

    part.position.set(10.4, -30, 5);
    pins.place(part, parts, () => false, UP);
    pins.draw(above(), 100, 100);
    expect(drawn(pins)[0]).toBe("translate(50px, 51px)");
  });

  it("hides the pin of a part that is out of sight", () => {
    const part = new Mesh(box, grey);
    const pins = createPins();
    pins.show([{ n: 1, paths: ["/a"] }]);
    pins.place(part, indexOf({ "/a": [{ mesh: part }] }), () => true, UP);
    pins.draw(above(), 100, 100);
    expect(drawn(pins)).toEqual(["hidden"]);
  });

  it("stands a label's tip on top of its parts, or on its point in mm in the drawing's frame, with its words", () => {
    const part = new Mesh(box, grey);
    part.position.set(10, 0, 0);
    const labels = createLabels();
    labels.show([
      { text: "Lift", paths: ["/a"] },
      { text: "Station 1", paths: [], at: [-20_000, 10_000, 0] },
    ]);
    // The point is in mm in the model's own frame, which stands 10 units right.
    labels.place(part, indexOf({ "/a": [{ mesh: part }] }), () => false, UP);
    labels.draw(above(), 100, 100);
    expect(drawn(labels)).toEqual(["translate(60px, 50px)", "translate(40px, 40px)"]);
    const words = (labels.layer as unknown as Made).children.map((label) => label.children[0]!.textContent);
    expect(words).toEqual(["Lift", "Station 1"]);
  });

  it("steps labels on one point apart, up while there is room above, then down, so each stays in the picture", () => {
    const labels = createLabels();
    // Three stations on one point 25 pixels from the top of the picture: room above for one label.
    labels.show(["A", "B", "C"].map((text) => ({ text, paths: [], at: [0, 25_000, 0] as [number, number, number] })));
    for (const label of (labels.layer as unknown as Made).children) Object.assign(label.children[0]!, { offsetWidth: 40, offsetHeight: 15 });
    labels.place(new Mesh(box, grey), indexOf({}), () => false, UP);
    labels.draw(above(), 100, 100);
    // Each is 20 high with its tip: the first stands on the point, the next ones under it, 3 apart.
    expect(drawn(labels)).toEqual(["translate(50px, 25px)", "translate(50px, 48px)", "translate(50px, 71px)"]);
  });
});
