import { describe, expect, it } from "vitest";
import { backdropOf } from "./backdrop";

describe("backdropOf", () => {
  it("keeps the page's own stage in the page's theme until someone chooses", () => {
    expect(backdropOf(undefined, true)).toEqual({ dark: true, scene: false, floor: null, factory: null });
    expect(backdropOf({ backdrop: "page" }, false).dark).toBe(false);
  });

  it("draws a colour of your own, and the stage is dark where the colour looks dark", () => {
    expect(backdropOf({ backdrop: "colour", colour: "#c02040" }, false)).toEqual({ style: { background: "#c02040" }, dark: true, scene: false, floor: null, factory: null });
    expect(backdropOf({ backdrop: "colour", colour: "#f0e68c" }, true).dark).toBe(false);
  });

  it("stands a drawn studio on its own round floor, in its own tone", () => {
    const dark = backdropOf({ backdrop: "studio-dark" }, false);
    expect(dark.dark).toBe(true);
    expect(dark.floor).toMatchObject({ soft: false });
    expect(backdropOf({ backdrop: "studio-soft" }, true)).toMatchObject({ dark: false, floor: { soft: true } });
  });

  it("builds a light factory, or shows the lighting room, behind the machine", () => {
    expect(backdropOf({ backdrop: "factory" }, true)).toMatchObject({ dark: false, scene: false, floor: null });
    expect(backdropOf({ backdrop: "factory" }, true).factory).not.toBeNull();
    expect(backdropOf({ backdrop: "scene" }, true)).toEqual({ dark: true, scene: true, floor: null, factory: null });
  });

  it("gives the outline a ground of its own in the page's theme, and of all backgrounds only the factory", () => {
    for (const dark of [true, false]) {
      expect(backdropOf({ backdrop: "colour", colour: "#c02040" }, dark, "outline")).toEqual({ dark, scene: false, floor: null, factory: null });
      expect(backdropOf({ backdrop: "factory" }, dark, "outline")).toMatchObject({ dark, factory: expect.any(Object) });
    }
  });

  it("makes the realistic factory a dark one, and leaves the other backgrounds as they are", () => {
    expect(backdropOf({ backdrop: "factory" }, false, "realistic").dark).toBe(true);
    expect(backdropOf({ backdrop: "studio-soft" }, true, "realistic")).toEqual(backdropOf({ backdrop: "studio-soft" }, true));
  });
});
