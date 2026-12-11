import { describe, expect, it } from "vitest";
import { guessUp, OldLookFile, Placement, placedAfter, placedBy, PlacementFile } from "./placement.ts";

describe("guessUp", () => {
  it("takes Y for the programs that draw with Y up, and Z for the rest and for no program", () => {
    expect(guessUp("Autodesk Inventor 2025")).toBe("y");
    expect(guessUp("SolidWorks 2024")).toBe("y");
    expect(guessUp("Siemens NX 2212")).toBe("z");
    expect(guessUp("Open CASCADE")).toBe("z");
    expect(guessUp(undefined)).toBe("z");
  });
});

describe("PlacementFile", () => {
  it("takes nothing chosen, an up axis alone, or an up axis with its front and floor", () => {
    expect(PlacementFile.safeParse({ format: 1 }).success).toBe(true);
    expect(PlacementFile.safeParse({ format: 1, up: "y" }).success).toBe(true);
    expect(PlacementFile.parse({ format: 1, up: "y", front: "-x", floor: -12.5 })).toEqual({ format: 1, up: "y", front: "-x", floor: -12.5 });
  });

  it("refuses a front or a floor without the up axis they were set with", () => {
    expect(PlacementFile.safeParse({ format: 1, front: "+x" }).success).toBe(false);
    expect(PlacementFile.safeParse({ format: 1, floor: 10 }).success).toBe(false);
  });

  it("refuses a front along the up axis, and a floor that isn't a number", () => {
    expect(PlacementFile.safeParse({ format: 1, up: "z", front: "+z" }).success).toBe(false);
    expect(PlacementFile.safeParse({ format: 1, up: "y", front: "-y" }).success).toBe(false);
    expect(PlacementFile.safeParse({ format: 1, up: "z", floor: Number.POSITIVE_INFINITY }).success).toBe(false);
    expect(Placement.safeParse({ up: "y", front: "+y" }).success).toBe(false);
  });
});

describe("placedBy", () => {
  it("stands a module nobody placed on the guessed axis, front at that axis's own front, on its lowest point", () => {
    expect(placedBy({}, "z")).toEqual({ up: "z", front: "-y" });
    expect(placedBy({}, "y")).toEqual({ up: "y", front: "+z" });
  });

  it("takes the builder's choices over the guess", () => {
    expect(placedBy({ up: "y" }, "z")).toEqual({ up: "y", front: "+z" });
    expect(placedBy({ up: "z", front: "+x", floor: 40 }, "y")).toEqual({ up: "z", front: "+x", floor: 40 });
  });
});

describe("placedAfter", () => {
  it("drops the front and the floor when the up axis changes, and keeps them when it stays", () => {
    const chosen = { up: "z", front: "+x", floor: 40 } as const;
    expect(placedAfter(chosen, "z", { up: "y" })).toEqual({ up: "y" });
    expect(placedAfter(chosen, "z", { up: "z" })).toBe(chosen);
  });

  it("chooses the up axis shown with a front or a floor, so they keep the axis they were set with", () => {
    expect(placedAfter({}, "y", { front: "-x" })).toEqual({ up: "y", front: "-x" });
    expect(placedAfter({ up: "z", front: "+x" }, "y", { floor: 12.5 })).toEqual({ up: "z", front: "+x", floor: 12.5 });
  });

  it("takes the floor back to the lowest point", () => {
    expect(placedAfter({ up: "z", floor: 12.5 }, "z", { floor: undefined })).toStrictEqual({ up: "z" });
  });
});

describe("OldLookFile", () => {
  it("reads the up axis an older look.json holds, and nothing else", () => {
    expect(OldLookFile.parse({ format: 1, up: "y", light: { scene: "lab" } })).toEqual({ format: 1, up: "y" });
  });
});
