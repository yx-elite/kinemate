import { coverFamilies, coverMist, palette } from "@kinemate/design";
import { describe, expect, it } from "vitest";
import { coverOf } from "./cover";

describe("coverOf", () => {
  it("gives the same cover for the same workspace every time", () => {
    expect(coverOf("line-1")).toEqual(coverOf("line-1"));
  });

  it("uses one whole colour family and the mist, never lime", () => {
    for (const id of ["a", "line-1", "Packing line", "conveyor-2"]) {
      const { colours } = coverOf(id);
      expect(colours).toHaveLength(4);
      expect(colours.filter((colour) => colour === coverMist)).toHaveLength(1);
      const pastels = colours.filter((colour) => colour !== coverMist).toSorted();
      expect(Object.values(coverFamilies).map((family) => family.toSorted())).toContainEqual(pastels);
      expect(colours).not.toContain(palette.lime);
    }
  });

  it("gives every family to some workspace", () => {
    const used = new Set(Array.from({ length: 60 }, (_, i) => coverOf(`workspace-${i}`).colours.filter((c) => c !== coverMist).toSorted().join()));
    expect(used.size).toBe(Object.keys(coverFamilies).length);
  });

  it("gives different workspaces different covers", () => {
    const covers = new Set(Array.from({ length: 20 }, (_, i) => JSON.stringify(coverOf(`workspace-${i}`))));
    expect(covers.size).toBe(20);
  });
});
