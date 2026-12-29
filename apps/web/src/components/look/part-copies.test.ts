import type { TreeNode } from "@kinemate/schema";
import { describe, expect, it } from "vitest";
import { partCopies, sourceOf } from "./part-copies";

/** A line with two frames and two pallets. One bolt design sits in every one of them. */
const nodes: TreeNode[] = [
  ["Line", "#1", "assembly"],
  ["Line/Frame A:1", "#2", "assembly"],
  ["Line/Frame A:1/Bolt:1", "#9", "part"],
  ["Line/Frame B:1", "#3", "assembly"],
  ["Line/Frame B:1/Bolt:1", "#9", "part"],
  ["Line/Pallet:1", "#4", "assembly"],
  ["Line/Pallet:1/Plate:1", "#5", "part"],
  ["Line/Pallet:1/Bolt:1", "#9", "part"],
  ["Line/Pallet:2", "#4", "assembly"],
  ["Line/Pallet:2/Plate:1", "#5", "part"],
  ["Line/Pallet:2/Bolt:1", "#9", "part"],
].map(([path, design, kind]) => ({ path, name: path.split("/").at(-1)!, parent: path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : null, design, kind: kind as TreeNode["kind"] }));

const copies = partCopies(nodes);
const glass = { finish: "glass" } as const;
const steel = { finish: "steel" } as const;
const rubber = { finish: "rubber" } as const;
const source = (byPart: Record<string, { finish: "glass" | "steel" | "rubber" }>, path: string) => sourceOf(byPart, copies.of(path), copies.isPart(path));

describe("partCopies", () => {
  it("finds every copy of a part or sub-assembly, anywhere in the machine", () => {
    expect(copies.of("Line/Pallet:2/Plate:1")).toEqual(["Line/Pallet:1/Plate:1", "Line/Pallet:2/Plate:1"]);
    expect(copies.of("Line/Pallet:1")).toEqual(["Line/Pallet:1", "Line/Pallet:2"]);
    expect(copies.of("Line/Frame B:1/Bolt:1")).toHaveLength(4);
    expect(copies.of("Line/Gone:1")).toEqual(["Line/Gone:1"]);
    expect(copies.isPart("Line/Pallet:1")).toBe(false);
    expect(copies.isPart("Line/Pallet:1/Plate:1")).toBe(true);
  });

  it("finds the copies of several parts, each once", () => {
    expect(copies.all(["Line/Pallet:2/Plate:1", "Line/Pallet:1/Plate:1", "Line/Frame A:1", "Line/Gone:1"])).toEqual(["Line/Pallet:1/Plate:1", "Line/Pallet:2/Plate:1", "Line/Frame A:1", "Line/Gone:1"]);
  });

  it("keeps a path the tree doesn't have, also one that reads like a design", () => {
    const plates = ["Line/Pallet:1/Plate:1", "Line/Pallet:2/Plate:1"];
    expect(copies.all([plates[0], "#5"])).toEqual([...plates, "#5"]);
    expect(copies.all(["#5", plates[0]])).toEqual(["#5", ...plates]);
  });

  it("knows whether there is a copy left to add, and counts those inside a sub-assembly of the list", () => {
    expect(copies.more(["Line/Pallet:1"])).toBe(true);
    expect(copies.more(["Line/Pallet:1", "Line/Pallet:2"])).toBe(false);
    expect(copies.more(["Line/Frame A:1"])).toBe(false);
    const bolts = ["Line/Frame A:1/Bolt:1", "Line/Frame B:1/Bolt:1"];
    expect(copies.more(["Line/Pallet:1", ...bolts])).toBe(true);
    expect(copies.more(["Line/Pallet:1", "Line/Pallet:2", ...bolts])).toBe(false);
  });

  it("resets a part from any copy, whichever copy its choice was made on", () => {
    const mine = copies.about(["Line/Pallet:2/Plate:1"]);
    expect(mine("Line/Pallet:1/Plate:1")).toBe(true);
    expect(mine("Line/Pallet:1")).toBe(false);
    expect(mine("Line/Pallet:1/Bolt:1")).toBe(false);
  });

  it("resets a sub-assembly with every part inside it, also where a part's choice was made on a copy outside", () => {
    const mine = copies.about(["Line/Pallet:2"]);
    expect(["Line/Pallet:1", "Line/Pallet:1/Plate:1", "Line/Frame B:1/Bolt:1"].every(mine)).toBe(true);
    expect(mine("Line/Frame A:1")).toBe(false);
    expect(mine("Line")).toBe(false);
  });

  it("resets several parts at once", () => {
    const mine = copies.about(["Line/Pallet:2/Plate:1", "Line/Frame A:1"]);
    expect(["Line/Pallet:1/Plate:1", "Line/Frame A:1", "Line/Pallet:1/Bolt:1"].every(mine)).toBe(true);
    expect([mine("Line/Pallet:1"), mine("Line/Frame B:1")]).toEqual([false, false]);
  });

  it("tells a choice saved for a part the tree no longer has by its path", () => {
    const mine = partCopies([]).about(["Line/Pallet:2"]);
    expect(mine("Line/Pallet:2/Old plate:1")).toBe(true);
    expect(mine("Line/Pallet:1")).toBe(false);
  });
});

describe("sourceOf", () => {
  it("shows a choice made on one copy on every other copy", () => {
    expect(source({ "Line/Pallet:1/Plate:1": glass }, "Line/Pallet:2/Plate:1")).toEqual({ own: glass });
    expect(source({ "Line/Pallet:1": steel }, "Line/Pallet:2")).toEqual({ own: steel });
  });

  it("shows the choice made last when two copies each have one", () => {
    expect(source({ "Line/Pallet:2/Plate:1": steel, "Line/Pallet:1/Plate:1": glass }, "Line/Pallet:2/Plate:1")).toEqual({ own: glass });
  });

  it("lets a part's own choice win over a sub-assembly's, as the 3D view draws it", () => {
    expect(source({ "Line/Frame A:1/Bolt:1": glass, "Line/Pallet:1": steel }, "Line/Pallet:2/Bolt:1")).toEqual({ own: glass });
  });

  it("follows the sub-assembly that holds another copy, because one shape draws them all", () => {
    expect(source({ "Line/Frame A:1": rubber }, "Line/Frame B:1/Bolt:1")).toEqual({ around: { path: "Line/Frame A:1", choice: rubber } });
    expect(source({ "Line/Pallet:1": steel }, "Line/Pallet:2/Plate:1")).toEqual({ around: { path: "Line/Pallet:1", choice: steel } });
  });

  it("follows the innermost sub-assembly, and of two at one depth the one chosen last", () => {
    expect(source({ "Line/Pallet:1": steel, Line: rubber }, "Line/Pallet:2/Plate:1")).toEqual({ around: { path: "Line/Pallet:1", choice: steel } });
    expect(source({ "Line/Frame B:1": steel, "Line/Frame A:1": rubber }, "Line/Pallet:1/Bolt:1")).toEqual({ around: { path: "Line/Frame A:1", choice: rubber } });
  });

  it("finds nothing when no choice reaches the part", () => {
    expect(source({ "Line/Frame A:1": rubber }, "Line/Pallet:2/Plate:1")).toEqual({});
  });
});
