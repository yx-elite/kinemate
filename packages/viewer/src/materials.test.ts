import { stageMaterials } from "@kinemate/design/tokens";
import { Color } from "three";
import { describe, expect, it } from "vitest";
import { chosenLook, FINISHES, lookOf } from "./materials.ts";

/** A colour as a STEP file gives it, on screen, turned into three.js's linear light. */
const look = (hex: string) => lookOf(new Color(hex));

describe("lookOf", () => {
  it("draws a mid grey as bare aluminium, in the lighter shade when it is light", () => {
    for (const colour of ["#808080", "#a9b0b8", "#bebcba", "#c0c0c0"]) expect(look(colour), colour).toMatchObject({ finish: "aluminium", colour: stageMaterials.aluminium });
    expect(look("#e8e8e8")).toMatchObject({ finish: "aluminium", colour: stageMaterials.aluminiumLight });
  });

  it("draws a dark grey as black plastic, and near-white as white plastic", () => {
    for (const colour of ["#000000", "#454545", "#5a5a5a"]) expect(look(colour), colour).toMatchObject({ finish: "plastic", colour: stageMaterials.black });
    for (const colour of ["#ffffff", "#fefeff", "#fafafa", "#f4f4f4"]) expect(look(colour), colour).toMatchObject({ finish: "plastic", colour: stageMaterials.white });
  });

  it("takes a grey with a faint tint for a grey, also near white", () => {
    // A cool grey, as many design programs colour aluminium, and a white with a hint of blue.
    expect(look("#a9b0b8").finish).toBe("aluminium");
    expect(look("#fefeff").finish).toBe("plastic");
    expect(look("#cad1ee").finish).toBe("paint");
  });

  it("keeps a real colour as paint in its own colour: red a little metallic, yellow matt", () => {
    for (const colour of ["#2b4ea8", "#d32f36", "#1e6b3a", "#f2d21c"]) expect(look(colour), colour).toMatchObject({ finish: "paint" });
    expect(look("#d32f36").colour).toBeUndefined();
    expect(look("#d32f36").metal).toBeGreaterThan(look("#2b4ea8").metal);
    expect(look("#f2d21c").rough).toBeGreaterThan(look("#2b4ea8").rough);
  });
});

describe("chosenLook", () => {
  it("draws a chosen metal in the metal's own colour, unless someone gave another", () => {
    expect(chosenLook({ finish: "steel" })).toMatchObject({ finish: "steel", colour: stageMaterials.steel, metal: FINISHES.steel.metal });
    expect(chosenLook({ finish: "aluminium", colour: "#202020" }).colour).toBe("#202020");
  });

  it("keeps the part's own colour for paint and plastic nobody gave a colour", () => {
    expect(chosenLook({ finish: "paint" }).colour).toBeUndefined();
    expect(chosenLook({ finish: "plastic", colour: "#ff8800" }).colour).toBe("#ff8800");
  });
});

describe("see-through colours", () => {
  it("draws a see-through colour as glass: clear when it is grey, else in its own colour", () => {
    expect(lookOf(new Color("#9a9a9a"), 0.46)).toMatchObject({ finish: "glass", colour: stageMaterials.glass });
    expect(lookOf(new Color("#c02020"), 0.66)).toMatchObject({ finish: "glass", colour: undefined });
    expect(lookOf(new Color("#9a9a9a"), 1).finish).toBe("aluminium");
  });

  it("draws chosen glass and light in their own colour, and checker plate as light aluminium", () => {
    expect(chosenLook({ finish: "glass" }).colour).toBe(stageMaterials.glass);
    expect(chosenLook({ finish: "light-beam", colour: "#30ff60" }).colour).toBe("#30ff60");
    expect(chosenLook({ finish: "checker-plate" })).toMatchObject({ colour: stageMaterials.aluminiumLight, metal: FINISHES.aluminium.metal });
  });
});
