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
const { createLabels, createPins, stepUp } = await import("./pins.ts");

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
/** How far each marker stepped from its point: up is less than 0, as in CSS. */
const stepped = (pins: { layer: HTMLElement }) => (pins.layer as unknown as Made).children.map((pin) => pin.children[1]!.style.transform ?? "");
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
    const words = (labels.layer as unknown as Made).children.map((label) => label.children[1]!.children[0]!.textContent);
    expect(words).toEqual(["Lift", "Station 1"]);
  });

  it("steps labels on one point apart, up while there is room above, then down, so each stays in the picture", () => {
    const labels = createLabels();
    // Three stations on one point 25 pixels from the top of the picture: room above for one label.
    labels.show(["A", "B", "C"].map((text) => ({ text, paths: [], at: [0, 25_000, 0] as [number, number, number] })));
    for (const label of (labels.layer as unknown as Made).children) Object.assign(label.children[1]!.children[0]!, { offsetWidth: 40, offsetHeight: 15 });
    labels.place(new Mesh(box, grey), indexOf({}), () => false, UP);
    labels.draw(above(), 100, 100);
    // Each is 20 high with its tip: the first stands on the point, the next ones under it, 3 apart.
    expect(drawn(labels)).toEqual(Array(3).fill("translate(50px, 25px)"));
    expect(stepped(labels)).toEqual(["", "translateY(23px)", "translateY(46px)"]);
  });

  it("stands a number just over a word on the same point, and a second number over the first, each with a line to its point", () => {
    const labels = createLabels();
    const pins = createPins();
    const at = [0, -40_000, 0] as [number, number, number];
    labels.show([{ text: "Removed", paths: [], at }]);
    Object.assign((labels.layer as unknown as Made).children[0]!.children[1]!.children[0]!, { offsetWidth: 60, offsetHeight: 21 });
    const part = new Mesh(box, grey);
    part.position.set(0, -41, 0);
    const parts = indexOf({ "/a": [{ mesh: part }] });
    pins.show([{ n: 1, paths: ["/a"] }, { n: 2, paths: ["/a"] }]);
    labels.place(new Mesh(box, grey), parts, () => false, UP);
    pins.place(part, parts, () => false, UP);
    const taken: Parameters<typeof stepUp>[0][number][] = [];
    labels.draw(above(), 100, 100, { taken });
    pins.draw(above(), 100, 100, { taken });
    expect(stepped(labels)).toEqual([""]);
    // A head ends 9 over its point. The word is 26 high with its tip, and there are 3 between them.
    expect(taken.map(({ top, bottom }) => [top - taken[0]!.bottom, bottom - taken[0]!.bottom])).toEqual([[-26, 0], [-49, -29], [-72, -52]]);
    const lines = (pins.layer as unknown as Made).children.map((pin) => pin.children[0]!.style.transform);
    expect(lines).toEqual(stepped(pins).map((step) => step.replace(/translateY\(-(\d+)px\)/, "scaleY($1)")));
    // They come into sight in their places, with no glide.
    expect((pins.layer as unknown as Made).children[0]!.children[1]!.style.transition).toBe("none");
  });
});

describe("stepUp", () => {
  const word = { left: 100, right: 160, top: 100, bottom: 120 };
  const head = (x: number, bottom: number) => ({ left: x, right: x + 20, top: bottom - 20, bottom });

  it("leaves a marker with room where it is", () => {
    expect(stepUp([], head(100, 120))).toBe(0);
    expect(stepUp([word], head(163, 120))).toBe(0);
    expect(stepUp([word], head(120, 97))).toBe(0);
  });

  it("steps over the nearest place with room for it, past all that stand there", () => {
    expect(stepUp([word], head(120, 115))).toBe(18);
    // Too little room between the word and what stands over it.
    expect(stepUp([word, head(120, 85)], head(120, 115))).toBe(53);
  });

  it("steps down under when up would leave the picture", () => {
    expect(stepUp([{ ...word, top: 10, bottom: 30 }], head(120, 28))).toBe(-25);
  });

  it("stays away until it has some room to spare, so it never flickers at an edge", () => {
    expect(stepUp([word], head(165, 120), 23)).toBe(23);
    expect(stepUp([word], head(168, 120), 23)).toBe(0);
    expect(stepUp([word], head(120, 145), 48)).toBe(48);
    expect(stepUp([word], head(120, 145))).toBe(0);
  });

  it("never leaves one on another, wherever they stand", () => {
    for (let seed = 0; seed < 200; seed++) {
      const taken: ReturnType<typeof head>[] = [];
      for (let at = 0; at < 12; at++) {
        const box = head(100 + ((seed * 37 + at * at * 53) % 90), 400 + ((seed * 71 + at * 29) % 70));
        const up = stepUp(taken, box);
        const now = { ...box, top: box.top - up, bottom: box.bottom - up };
        for (const other of taken) expect(now.left < other.right && now.right > other.left && now.top < other.bottom && now.bottom > other.top).toBe(false);
        taken.push(now);
      }
    }
  });
});
