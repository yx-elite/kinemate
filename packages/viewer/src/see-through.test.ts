import { Box3, BoxGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshMatcapMaterial, MeshStandardMaterial, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import "./test-canvas.ts";
import { createHiding } from "./hiding.ts";
import { indexParts } from "./part-index.ts";
import { createSeeThrough, inTheWay, MOST_SEE_THROUGH } from "./see-through.ts";

const box = new BoxGeometry(1, 1, 1);
const grey = new MeshStandardMaterial();

/**
 * A stopper at the origin under a cover at z = 2 and a belt at z = 4, seen from above. Beside them
 * three rollers drawn as copies of one: one above the stopper at z = 6, two off to the side.
 */
function machine() {
  const model = new Group();
  const stopper = new Mesh(box, grey);
  stopper.userData = { part: "Line/Stopper:1" };
  const cover = new Mesh(box, grey);
  cover.userData = { part: "Line/Guard:1/Cover:1" };
  cover.position.set(0, 0, 2);
  const belt = new Mesh(box, grey);
  belt.userData = { part: "Line/Belt:1" };
  belt.position.set(0, 0, 4);
  const rollers = new InstancedMesh(box, grey, 3);
  rollers.userData = { paths: ["Line/Roller:1", "Line/Roller:2", "Line/Roller:3"] };
  [
    [0, 0, 6],
    [5, 0, 0],
    [8, 0, 0],
  ].forEach(([x, y, z], copy) => rollers.setMatrixAt(copy, new Matrix4().makeTranslation(x, y, z)));
  model.add(stopper, cover, belt, rollers);
  model.updateWorldMatrix(true, true);
  return { model, stopper, rollers, parts: indexParts(model) };
}

const above = new Vector3(0, 0, 20);
const around = (piece: Mesh) => new Box3().setFromObject(piece);

describe("inTheWay", () => {
  it("finds every part between the camera and the target, the closest to the target first", () => {
    const { model, stopper, parts } = machine();
    const own = new Set(parts.piecesOf("Line/Stopper:1").map((piece) => piece.mesh));
    expect(inTheWay(model, parts, above, around(stopper), (piece) => own.has(piece.mesh))).toEqual(["Line/Guard:1/Cover:1", "Line/Belt:1", "Line/Roller:1"]);
  });

  it("never counts the target, a part behind it or a part beside the line of sight", () => {
    const { model, stopper, parts } = machine();
    const found = inTheWay(model, parts, new Vector3(0, 0, -20), around(stopper), () => false);
    expect(found).toEqual([]);
  });

  it("lets the rays through hidden parts, so a hidden part never turns see-through", () => {
    const { model, stopper, parts } = machine();
    const hiding = createHiding();
    hiding.apply(parts, ["Line/Guard:1", "Line/Roller:1"]);
    expect(inTheWay(model, parts, above, around(stopper), hiding.hides)).toEqual(["Line/Belt:1"]);
  });

  it("finds nothing when the camera stands inside the target", () => {
    const { model, parts } = machine();
    expect(inTheWay(model, parts, new Vector3(0, 0, 3), new Box3(new Vector3(-1, -1, -1), new Vector3(1, 1, 5)), () => false)).toEqual([]);
  });

  it(`stops at ${MOST_SEE_THROUGH} parts`, () => {
    const model = new Group();
    const plates = new InstancedMesh(box, grey, MOST_SEE_THROUGH + 5);
    plates.userData = { paths: Array.from({ length: MOST_SEE_THROUGH + 5 }, (_, at) => `Stack/Plate:${at + 1}`) };
    for (let at = 0; at < MOST_SEE_THROUGH + 5; at++) plates.setMatrixAt(at, new Matrix4().makeTranslation(0, 0, 2 + at * 2));
    model.add(plates);
    model.updateWorldMatrix(true, true);
    const found = inTheWay(model, indexParts(model), new Vector3(0, 0, 500), new Box3(new Vector3(-0.5, -0.5, -0.5), new Vector3(0.5, 0.5, 0.5)), () => false);
    expect(found).toHaveLength(MOST_SEE_THROUGH);
    expect(found[0]).toBe("Stack/Plate:1");
  });
});

describe("createSeeThrough", () => {
  /** The glass copies and the fading copies in the parts' own look, by what they draw with. */
  const drawn = (glass: ReturnType<typeof createSeeThrough>) => {
    const meshes: Mesh[] = [];
    glass.group.traverse((child) => {
      if (child instanceof Mesh && child.parent?.visible) meshes.push(child);
    });
    return { glass: meshes.filter((mesh) => mesh.material instanceof MeshMatcapMaterial), own: meshes.filter((mesh) => !(mesh.material instanceof MeshMatcapMaterial)) };
  };

  it("fades a part from its own look into glass, where it stands, and holds its pieces hidden", () => {
    const { parts, rollers } = machine();
    const glass = createSeeThrough(100);
    const hiding = createHiding();
    const want = new Map([
      ["Line/Belt:1", parts.piecesOf("Line/Belt:1")],
      ["Line/Roller:1", parts.piecesOf("Line/Roller:1")],
    ]);
    glass.set(want, hiding.placeOf);
    expect(glass.held()).toEqual(["Line/Belt:1", "Line/Roller:1"]);
    expect(glass.has({ mesh: rollers, copy: 0 })).toBe(true);
    expect(glass.has({ mesh: rollers, copy: 1 })).toBe(false);
    // At first both show: the glass and the part's own look, which fades out.
    expect(drawn(glass).glass).toHaveLength(2);
    expect(drawn(glass).own).toHaveLength(2);
    const roller = drawn(glass).glass.find((mesh) => mesh instanceof InstancedMesh) as InstancedMesh;
    expect(new Vector3().setFromMatrixPosition(roller.getMatrixAt(0, new Matrix4())).z).toBe(6);

    expect(glass.step(0)).toEqual({ fading: true, solid: false });
    expect(glass.step(50)).toEqual({ fading: true, solid: false });
    expect(glass.step(100)).toEqual({ fading: true, solid: false });
    // Glass alone now.
    expect(drawn(glass).own).toHaveLength(0);
    expect(glass.step(150)).toEqual({ fading: false, solid: false });
    glass.dispose();
  });

  it("drops a part that hides at once, and leaves the others at their step", () => {
    const { parts } = machine();
    const glass = createSeeThrough(100);
    const both = new Map(["Line/Belt:1", "Line/Roller:1"].map((path) => [path, parts.piecesOf(path)]));
    glass.set(both, createHiding().placeOf);
    glass.step(0);
    glass.step(100);
    glass.only(new Map([["Line/Belt:1", both.get("Line/Belt:1")!]]));
    expect(glass.held()).toEqual(["Line/Belt:1"]);
    // Still glass alone: it fades no second time.
    expect([drawn(glass).glass.length, drawn(glass).own.length]).toEqual([1, 0]);
    expect(glass.step(150)).toEqual({ fading: false, solid: false });
    glass.dispose();
  });

  it("fades a part left out back to solid, and lets its pieces show once it is", () => {
    const { parts } = machine();
    const glass = createSeeThrough(100);
    const hiding = createHiding();
    glass.set(new Map([["Line/Belt:1", parts.piecesOf("Line/Belt:1")]]), hiding.placeOf);
    glass.step(0);
    glass.step(100);
    glass.set(new Map([["Line/Roller:1", parts.piecesOf("Line/Roller:1")]]), hiding.placeOf);
    // The belt still fades out, so its pieces stay hidden, while the roller fades in.
    expect(glass.held().sort()).toEqual(["Line/Belt:1", "Line/Roller:1"]);
    glass.step(200);
    expect(glass.step(250)).toEqual({ fading: true, solid: false });
    expect(glass.step(300)).toEqual({ fading: true, solid: true });
    expect(glass.held()).toEqual(["Line/Roller:1"]);
    glass.dispose();
  });

  it("turns at once with no time to fade, and clear makes every part solid at once", () => {
    const { parts } = machine();
    const glass = createSeeThrough(0);
    glass.set(new Map([["Line/Belt:1", parts.piecesOf("Line/Belt:1")]]), createHiding().placeOf);
    expect(drawn(glass).own).toHaveLength(0);
    glass.set(new Map(), createHiding().placeOf);
    expect(glass.held()).toEqual([]);
    glass.set(new Map([["Line/Belt:1", parts.piecesOf("Line/Belt:1")]]), createHiding().placeOf);
    glass.clear();
    expect(glass.held()).toEqual([]);
    expect(glass.group.children).toHaveLength(0);
    glass.dispose();
  });
});
