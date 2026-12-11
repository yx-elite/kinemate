import { describe, expect, it } from "vitest";
import { colourName } from "./colour-name";

describe("colourName", () => {
  it("names greys by how light they are", () => {
    expect(colourName("#000000")).toBe("Black");
    expect(colourName("#454545")).toBe("Dark grey");
    expect(colourName("#a9b0b8")).toBe("Grey");
    expect(colourName("#d0d0d0")).toBe("Light grey");
    expect(colourName("#fefeff")).toBe("White");
  });

  it("names a colour by its hue, darker or lighter when it is", () => {
    expect(colourName("#d32f36")).toBe("Red");
    expect(colourName("#f2d21c")).toBe("Yellow");
    expect(colourName("#2b4ea8")).toBe("Blue");
    expect(colourName("#0d2a12")).toBe("Dark green");
    expect(colourName("#cad1ee")).toBe("Light blue");
    expect(colourName("#6b3a10")).toBe("Brown");
  });
});
