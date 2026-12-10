import { describe, expect, it } from "vitest";
import { guessUp, LIGHT_DEFAULTS, Light, litBy, LookFile, SUNS } from "./look.ts";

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
