import { stageMaterials } from "@kinemate/design/tokens";
import { BoxGeometry, Color, Group, Mesh, MeshStandardMaterial } from "three";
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

const colourOf = (mesh: Mesh) => `#${(mesh.material as MeshStandardMaterial).color.getHexString()}`;
const sRGB = (hex: string) => `#${new Color(hex).getHexString()}`;

describe("createPartMaterials", () => {
  it("guesses each colour's material, and lists the colours with how many parts have them", () => {
    const { model, parts, leg1, guard } = machine();
    const looks = createPartMaterials(false);
    looks.apply(model, parts, {});
    expect(colourOf(leg1)).toBe(sRGB(stageMaterials.aluminium));
    expect(colourOf(guard)).toBe("#c02020");
    expect(looks.used(model, parts)).toEqual([
      { colour: "#a0a0a0", parts: 2, auto: "aluminium", autoColour: stageMaterials.aluminium },
      { colour: "#c02020", parts: 1, auto: "paint", autoColour: "#c02020" },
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
    expect(Object.keys(grey.defines!)).toEqual(["STANDARD"]);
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
    expect(looks.used(model, parts)).toContainEqual({ colour: "#c02020", parts: 1, auto: "glass", autoColour: "#c02020" });
    expect(colourOf(guard)).toBe("#c02020");
    // Chosen as paint, it is solid.
    looks.apply(model, parts, { byColour: { "#c02020": { finish: "paint" } } });
    expect(red).toMatchObject({ transparent: false, opacity: 1 });
  });
});
