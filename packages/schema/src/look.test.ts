import { describe, expect, it } from "vitest";
import { BACKGROUND_DEFAULTS, backedBy, gradedBy, guessUp, LEVELS, LIGHT_DEFAULTS, Light, litBy, LookFile, Quality, SUNS } from "./look.ts";

describe("guessUp", () => {
  it("takes Y for the programs that draw with Y up, and Z for the rest and for no program", () => {
    expect(guessUp("Autodesk Inventor 2025")).toBe("y");
    expect(guessUp("SolidWorks 2024")).toBe("y");
    expect(guessUp("Siemens NX 2212")).toBe("z");
    expect(guessUp("Open CASCADE")).toBe("z");
    expect(guessUp(undefined)).toBe("z");
  });
});

describe("litBy", () => {
  it("lights a module nobody changed with the defaults and the default sun's place", () => {
    expect(litBy()).toEqual({ ...LIGHT_DEFAULTS, ...SUNS[LIGHT_DEFAULTS.sun] });
    expect(litBy({})).toEqual(litBy());
  });

  it("stands the sun where the chosen one stands", () => {
    expect(litBy({ sun: "backlit" })).toMatchObject({ sun: "backlit", ...SUNS.backlit });
  });

  it("lets a direction or height set by hand win over the chosen sun's", () => {
    expect(litBy({ sun: "morning", sunHeight: 70 })).toMatchObject({ sunHeight: 70, sunDirection: SUNS.morning.sunDirection });
  });
});

describe("Light", () => {
  it("takes any part of the settings, and refuses a value outside its limits or an unknown scene", () => {
    expect(Light.safeParse({ scene: "warehouse", brightness: 1.2 }).success).toBe(true);
    expect(Light.safeParse({ brightness: 9 }).success).toBe(false);
    expect(Light.safeParse({ scene: "beach" }).success).toBe(false);
    expect(Light.safeParse({ sunColour: "red" }).success).toBe(false);
  });

  it("is optional in look.json, so a file from before the light settings still reads", () => {
    expect(LookFile.parse({ format: 1, up: "y" })).toEqual({ format: 1, up: "y" });
  });
});

describe("gradedBy", () => {
  it("draws a module nobody changed at high, with the shadow on the floor", () => {
    expect(gradedBy()).toEqual({ preset: "automatic", level: "high", floorShadow: true, ...LEVELS.high });
  });

  it("steps automatic down to standard once the picture was slow, and no other choice", () => {
    expect(gradedBy({}, true)).toMatchObject({ level: "standard", ...LEVELS.standard });
    expect(gradedBy({ preset: "ultra" }, true)).toMatchObject({ level: "ultra", ...LEVELS.ultra });
  });

  it("keeps a sharpness or shadow detail set by hand over the level's own", () => {
    expect(gradedBy({ preset: "standard", sharpness: 2 })).toMatchObject({ sharpness: 2, shadowDetail: LEVELS.standard.shadowDetail });
  });
});

describe("Quality", () => {
  it("takes any part of the settings, and refuses a size Kinemate doesn't draw", () => {
    expect(Quality.safeParse({ preset: "ultra", shadowDetail: 4096, floorShadow: false }).success).toBe(true);
    expect(Quality.safeParse({ sharpness: 3 }).success).toBe(false);
    expect(Quality.safeParse({ shadowDetail: 1000 }).success).toBe(false);
    expect(Quality.safeParse({ preset: "best" }).success).toBe(false);
  });
});

describe("backedBy", () => {
  it("shows the page's own stage until someone chooses", () => {
    expect(backedBy()).toEqual(BACKGROUND_DEFAULTS);
  });

  it("keeps a colour of your own while another backdrop shows", () => {
    expect(backedBy({ backdrop: "studio", colour: "#102030" })).toEqual({ backdrop: "studio", colour: "#102030" });
  });

  it("is saved in the look file, and a backdrop nobody made is refused", () => {
    expect(LookFile.parse({ format: 1, background: { backdrop: "mist" } }).background).toEqual({ backdrop: "mist" });
    expect(LookFile.safeParse({ format: 1, background: { backdrop: "neon" } }).success).toBe(false);
  });
});
