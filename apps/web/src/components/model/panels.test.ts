import { type PanelId, PanelPlaces } from "@kinemate/schema";
import { describe, expect, it } from "vitest";
import { dropAt, frontOf, type Ground, layoutOf, moved, placesFor, shareStack, sideOf, without } from "./panels";

const sides = placesFor("sides");
const ground: Ground = { width: 1200, height: 600, open: { left: 260, right: 344 }, split: { left: 0.5, right: 0.5 }, strip: { left: 0, right: 32 } };
const ids: PanelId[] = ["parts", "details", "chat"];

describe("the places of the panels", () => {
  it("knows its ready-made places, whatever order the floating ones came in", () => {
    expect(layoutOf(sides)).toBe("sides");
    expect(layoutOf({ left: [], right: [], float: ["chat", "parts", "details"] })).toBe("float");
    expect(layoutOf(moved(sides, "chat", { to: "left", at: "below" }))).toBeNull();
  });

  it("keeps every panel in one place, wherever one is dropped", () => {
    for (const from of [sides, placesFor("float"), placesFor("right")])
      for (const id of ids)
        for (const x of [5, 150, 600, 900, 1195])
          for (const y of [10, 300, 590]) {
            const next = moved(from, id, dropAt(from, id, { x, y }, ground).drop);
            expect(PanelPlaces.safeParse(next).success, JSON.stringify({ from, id, x, y, next })).toBe(true);
          }
  });

  it("splits a side in half at its top and bottom, and makes a tab in the middle", () => {
    const at = (y: number) => moved(sides, "parts", dropAt(sides, "parts", { x: 1100, y }, ground).drop).right;
    expect(at(20)).toEqual([["parts"], ["details", "chat"]]);
    expect(at(580)).toEqual([["details", "chat"], ["parts"]]);
    expect(at(300)).toEqual([["details", "chat", "parts"]]);
  });

  it("never splits a side into three", () => {
    const split = moved(sides, "chat", { to: "right", at: "below" });
    expect(split.right).toEqual([["details"], ["chat"]]);
    expect(moved(split, "parts", { to: "right", at: "above" }).right).toEqual([["parts"], ["details", "chat"]]);
  });

  it("leaves a panel where it is over the strip that holds its name, and lands another one there", () => {
    const over = { x: 1190, y: 20 };
    expect(dropAt(sides, "chat", over, ground)).toEqual({ drop: { to: "stay" }, box: null });
    expect(moved(sides, "chat", { to: "stay" })).toBe(sides);
    expect(dropAt(sides, "parts", over, ground).drop).toEqual({ to: "right", at: "above" });
  });

  it("floats in the middle, and takes a whole empty side", () => {
    expect(dropAt(sides, "chat", { x: 600, y: 300 }, ground)).toEqual({ drop: { to: "float" }, box: null });
    const float = placesFor("float");
    const empty = { ...ground, open: { left: 0, right: 0 } };
    expect(dropAt(float, "parts", { x: 40, y: 300 }, empty)).toEqual({ drop: { to: "left", at: "all" }, box: { x: 0, y: 0, width: 260, height: 600 } });
  });

  it("knows which panels share one place, so one covers the other", () => {
    expect(shareStack(sides, "chat", "details")).toBe(true);
    // One over the other, on two sides, or floating, both show.
    expect(shareStack(moved(sides, "chat", { to: "right", at: "below" }), "chat", "details")).toBe(false);
    expect(shareStack(moved(sides, "chat", { to: "left", at: "below" }), "chat", "details")).toBe(false);
    expect(shareStack(moved(sides, "chat", { to: "float" }), "chat", "details")).toBe(false);
    expect(shareStack(placesFor("float"), "chat", "details")).toBe(false);
  });

  it("brings the panel you opened last to the front, of those there are", () => {
    expect(frontOf(["details", "chat"], ["chat", "parts"], () => true)).toBe("chat");
    expect(frontOf(["details", "chat"], [], () => true)).toBe("details");
    expect(frontOf(["details", "chat"], ["details"], (id) => id !== "details")).toBe("chat");
    expect(sideOf(sides, "parts")).toBe("left");
    expect(sideOf(placesFor("float"), "chat")).toBeNull();
  });

  it("leaves out a panel a page doesn't have, and the side or half it had to itself", () => {
    expect(without(sides, ["chat"])).toEqual({ left: [["parts"]], right: [["details"]], float: [] });
    const alone = moved(moved(sides, "chat", { to: "left", at: "below" }), "parts", { to: "float" });
    expect(without(alone, ["chat"])).toEqual({ left: [], right: [["details"]], float: ["parts"] });
    expect(without(sides, [])).toBe(sides);
  });
});
