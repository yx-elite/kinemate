import { stageMaterials } from "@kinemate/design/tokens";
import { BoxGeometry, Color, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial } from "three";
import { describe, expect, it } from "vitest";
import { FINISHES } from "./materials.ts";
import { indexParts } from "./part-index.ts";
import { createPartMaterials } from "./part-materials.ts";

/** A machine of three parts: two grey legs that share one material, and a red guard. */
function machine() {
  const grey = new MeshStandardMaterial({ color: "#a0a0a0" });
  const red = new MeshStandardMaterial({ color: "#c02020" });
  const part = (path: string, material: MeshStandardMaterial) => Object.assign(new Mesh(new BoxGeometry(), material), { userData: { part: path } });
  const model = new Group().add(part("Line/Leg:1", grey), part("Line/Leg:2", grey), part("Line/Guard", red));
  const [leg1, leg2, guard] = model.children as Mesh[];
  return { model, parts: indexParts(model), leg1, leg2, guard, grey, red };
}

/** A bolt drawn twice as two copies of one mesh, as the pack step shares a part a machine has more than once. */
function twoBolts(...paths: [string, string]) {
  const bolts = new InstancedMesh(new BoxGeometry(), new MeshStandardMaterial({ color: "#a0a0a0" }), 2);
  bolts.setMatrixAt(1, new Matrix4().makeTranslation(2, 0, 0));
  bolts.userData = { paths };
  const model = new Group().add(bolts);
  return { model, bolts, parts: indexParts(model) };
}

const colourOf = (mesh: Mesh) => `#${(mesh.material as MeshStandardMaterial).color.getHexString()}`;
const sRGB = (hex: string) => `#${new Color(hex).getHexString()}`;

describe("createPartMaterials", () => {
  it("guesses each colour's material, and lists the colours with the parts that have them", () => {
    const { model, parts, leg1, guard } = machine();
    const looks = createPartMaterials(false);
    looks.apply(model, parts, {});
    expect(colourOf(leg1)).toBe(sRGB(stageMaterials.aluminium));
    expect(colourOf(guard)).toBe("#c02020");
    expect(looks.used(model, parts)).toEqual([
      { colour: "#a0a0a0", parts: 2, paths: ["Line/Leg:1", "Line/Leg:2"], auto: "aluminium", autoColour: stageMaterials.aluminium },
      { colour: "#c02020", parts: 1, paths: ["Line/Guard"], auto: "paint", autoColour: "#c02020" },
    ]);
  });

  it("changes every part of a colour, and finds the colour again after the change", () => {
    const { model, parts, leg1, leg2 } = machine();
    const looks = createPartMaterials(false);
    looks.apply(model, parts, { byColour: { "#a0a0a0": { finish: "rubber" } } });
    expect(colourOf(leg1)).toBe(sRGB(stageMaterials.rubber));
    expect(colourOf(leg2)).toBe(sRGB(stageMaterials.rubber));
    expect((leg1.material as MeshStandardMaterial).roughness).toBe(FINISHES.rubber.rough);
    looks.apply(model, parts, {});
    expect(colourOf(leg1)).toBe(sRGB(stageMaterials.aluminium));
    expect(looks.coloursOf(parts, "Line/Leg:1")).toEqual(["#a0a0a0"]);
  });

  it("gives a part its own material, which wins over its colour's, and takes it back after", () => {
    const { model, parts, leg1, leg2, grey } = machine();
    const looks = createPartMaterials(false);
    looks.apply(model, parts, { byColour: { "#a0a0a0": { finish: "steel" } }, byPart: { "Line/Leg:1": { finish: "paint", colour: "#2040c0" } } });
    expect(colourOf(leg1)).toBe(sRGB("#2040c0"));
    expect(colourOf(leg2)).toBe(sRGB(stageMaterials.steel));
    expect(leg1.material).not.toBe(grey);
    looks.apply(model, parts, {});
    expect(leg1.material).toBe(grey);
    expect(colourOf(leg1)).toBe(sRGB(stageMaterials.aluminium));
  });

  it("lets a part's own choice win over a sub-assembly's on a mesh they share, whatever their names", () => {
    for (const other of ["B:1", "A much longer sub-assembly name:1"]) {
      const { model, bolts, parts } = twoBolts("Line/A:1/Bolt:1", `Line/${other}/Bolt:1`);
      createPartMaterials(false).apply(model, parts, { byPart: { "Line/A:1/Bolt:1": { finish: "paint", colour: "#2040c0" }, [`Line/${other}`]: { finish: "steel" } } });
      expect(colourOf(bolts)).toBe(sRGB("#2040c0"));
    }
  });

  it("shows the choice made last when two copies of one part each have one", () => {
    const [short, long] = ["Line/Belt:1/Motor:1", "Line/Belt with a long name:2/Motor:1"];
    const { model, bolts, parts } = twoBolts(short, long);
    const looks = createPartMaterials(false);
    const rubber = { finish: "rubber" } as const;
    const blue = { finish: "paint", colour: "#2040c0" } as const;
    looks.apply(model, parts, { byPart: { [short]: rubber, [long]: blue } });
    expect(colourOf(bolts)).toBe(sRGB("#2040c0"));
    looks.apply(model, parts, { byPart: { [long]: blue, [short]: rubber } });
    expect(colourOf(bolts)).toBe(sRGB(stageMaterials.rubber));
  });

  it("gives a mirrored copy, drawn on its own with the same shape, the choice of its part", () => {
    const { model, bolts } = twoBolts("Line/A:1/Bolt:1", "Line/A:1/Bolt:2");
    const mirrored = Object.assign(new Mesh(bolts.geometry, bolts.material), { userData: { part: "Line/B:1/Bolt:1" } });
    model.add(mirrored);
    const parts = indexParts(model);
    const looks = createPartMaterials(false);
    looks.apply(model, parts, { byPart: { "Line/A:1/Bolt:2": { finish: "paint", colour: "#2040c0" } } });
    expect([colourOf(bolts), colourOf(mirrored)]).toEqual([sRGB("#2040c0"), sRGB("#2040c0")]);
    looks.apply(model, parts, {});
    expect(mirrored.material).toBe(bolts.material);
  });

  it("keeps a part's own material while another colour changes, so its shaders are not built again", () => {
    const { model, parts, leg1 } = machine();
    const looks = createPartMaterials(false);
    const byPart = { "Line/Leg:1": { finish: "glass" } } as const;
    looks.apply(model, parts, { byPart });
    const own = leg1.material as MeshStandardMaterial;
    let freed = 0;
    own.addEventListener("dispose", () => freed++);
    looks.apply(model, parts, { byPart, byColour: { "#c02020": { finish: "rubber" } } });
    looks.apply(model, parts, { byPart: { "Line/Leg:1": { finish: "paint", colour: "#2040c0" } } });
    expect(leg1.material).toBe(own);
    expect(freed).toBe(0);
    expect(colourOf(leg1)).toBe(sRGB("#2040c0"));
  });

  it("lets a part inside a sub-assembly keep its own choice", () => {
    const { model, parts, leg1, guard } = machine();
    const looks = createPartMaterials(false);
    looks.apply(model, parts, { byPart: { "Line/Guard": { finish: "polished" }, Line: { finish: "plastic", colour: "#101010" } } });
    expect(colourOf(leg1)).toBe(sRGB("#101010"));
    expect(colourOf(guard)).toBe(sRGB(stageMaterials.polished));
  });

  it("keeps every finish matt in the plain picture", () => {
    const { model, parts, leg1 } = machine();
    createPartMaterials(true).apply(model, parts, { byColour: { "#a0a0a0": { finish: "polished" } } });
    expect((leg1.material as MeshStandardMaterial).metalness).toBe(0);
  });

  it("draws a colour as glass that casts no shadow, and as a solid again with its shadow", () => {
    const { model, parts, leg1, leg2, grey } = machine();
    for (const mesh of [leg1, leg2]) mesh.castShadow = true;
    const looks = createPartMaterials(false);
    looks.apply(model, parts, { byColour: { "#a0a0a0": { finish: "glass" } } });
    expect(grey).toMatchObject({ transparent: true, depthWrite: false });
    expect(leg1.castShadow).toBe(false);
    looks.apply(model, parts, {});
    expect(grey).toMatchObject({ transparent: false, depthWrite: true, opacity: 1 });
    // A solid again: no glass lines left, only the mark of a solid.
    expect(Object.keys(grey.defines!)).toEqual(["STANDARD", "KM_SOLID"]);
    expect(leg1.castShadow).toBe(true);
  });

  it("gives one part a light beam of its own, with its fade, and takes it back", () => {
    const { model, parts, leg1, leg2, grey } = machine();
    leg1.castShadow = true;
    const looks = createPartMaterials(false);
    looks.apply(model, parts, { byPart: { "Line/Leg:1": { finish: "light-beam" } } });
    expect(leg1.material).not.toBe(grey);
    expect(leg1.castShadow).toBe(false);
    expect(leg1.geometry.getAttribute("kmBeam")?.itemSize).toBe(2);
    expect(leg2.material).toBe(grey);
    const beam = leg1.material as MeshStandardMaterial;
    let freed = false;
    beam.addEventListener("dispose", () => (freed = true));
    looks.apply(model, parts, {});
    expect(leg1.material).toBe(grey);
    expect(leg1.castShadow).toBe(true);
    expect(freed).toBe(true);
  });

  it("guesses glass for a see-through CAD colour", () => {
    const { model, parts, guard, red } = machine();
    Object.assign(red, { transparent: true, opacity: 0.5 });
    const looks = createPartMaterials(false);
    looks.apply(model, parts, {});
    expect(looks.used(model, parts)).toContainEqual({ colour: "#c02020", parts: 1, paths: ["Line/Guard"], auto: "glass", autoColour: "#c02020" });
    expect(colourOf(guard)).toBe("#c02020");
    // Chosen as paint, it is solid.
    looks.apply(model, parts, { byColour: { "#c02020": { finish: "paint" } } });
    expect(red).toMatchObject({ transparent: false, opacity: 1 });
  });
});
