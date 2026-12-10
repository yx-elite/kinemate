import { describe, expect, it } from "vitest";
import { guessUp } from "./look.ts";

describe("guessUp", () => {
  it("takes Y for the programs that draw with Y up, and Z for the rest and for no program", () => {
    expect(guessUp("Autodesk Inventor 2025")).toBe("y");
    expect(guessUp("SolidWorks 2024")).toBe("y");
    expect(guessUp("Siemens NX 2212")).toBe("z");
    expect(guessUp("Open CASCADE")).toBe("z");
    expect(guessUp(undefined)).toBe("z");
  });
});
