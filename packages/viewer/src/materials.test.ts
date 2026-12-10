import { describe, expect, it } from "vitest";
import { kindOf } from "./materials.ts";

const hex = (colour: string) => [1, 3, 5].map((at) => parseInt(colour.slice(at, at + 2), 16) / 255) as [number, number, number];

describe("kindOf", () => {
  it("takes a mid grey for bare metal", () => {
    for (const colour of ["#c0c0c0", "#8a8c93", "#b4b8be", "#6e7278"]) expect(kindOf(...hex(colour)), colour).toBe("metal");
  });

  it("takes a real colour for paint, light or dark", () => {
    for (const colour of ["#2b4ea8", "#d32f36", "#e8791c", "#1e6b3a", "#f2d21c"]) expect(kindOf(...hex(colour)), colour).toBe("paint");
  });

  it("takes black and near-black for rubber", () => {
    for (const colour of ["#000000", "#1a1a1a", "#2a2c31"]) expect(kindOf(...hex(colour)), colour).toBe("rubber");
  });

  it("takes white and near-white for plastic", () => {
    for (const colour of ["#ffffff", "#f1f2f4", "#e8e8e8"]) expect(kindOf(...hex(colour)), colour).toBe("plastic");
  });

  it("keeps a grey with only a hint of colour as metal", () => {
    // A cool grey, as many design programs colour aluminium.
    expect(kindOf(...hex("#a9b0b8"))).toBe("metal");
  });
});
