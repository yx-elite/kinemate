import type { TreeNode } from "@kinemate/schema";
import { expect, test } from "vitest";
import { findRows, indexTree, rowsAbove, rowsBelow, startOpen, visibleRows } from "./tree-rows";

const node = (path: string, design: string, kind: TreeNode["kind"] = "part"): TreeNode => {
  const at = path.lastIndexOf("/");
  return { path, name: path.slice(at + 1), parent: at < 0 ? null : path.slice(0, at), design, kind };
};

const nodes = [
  node("Line", "#1", "assembly"),
  node("Line/Frame:1", "#2", "assembly"),
  node("Line/Frame:1/Leg 870:1", "#3"),
  node("Line/Frame:1/Leg 870:2", "#3"),
  node("Line/Frame:1/Rail:1", "#4"),
  node("Line/Motor:1", "#5"),
];
const index = indexTree(nodes);
const shown = (open: Set<string>, keep?: Set<string>) => visibleRows(index, open, keep).map((row) => `${"  ".repeat(row.depth)}${row.label}${row.copies > 1 ? ` ×${row.copies}` : ""}`);

test("starts with the top assembly open and the rest folded", () => {
  expect(shown(startOpen(index))).toEqual(["Line", "  Frame:1", "  Motor:1"]);
});

test("gathers copies of one design into one row that opens to each copy", () => {
  const open = new Set([...startOpen(index), "Line/Frame:1"]);
  expect(shown(open)).toEqual(["Line", "  Frame:1", "    Leg 870 ×2", "    Rail:1", "  Motor:1"]);
  const copies = visibleRows(index, open).find((row) => row.copies === 2)!;
  expect(copies.paths).toEqual(["Line/Frame:1/Leg 870:1", "Line/Frame:1/Leg 870:2"]);
  expect(shown(new Set([...open, copies.key]))).toEqual(["Line", "  Frame:1", "    Leg 870 ×2", "      Leg 870:1", "      Leg 870:2", "    Rail:1", "  Motor:1"]);
});

test("each row knows which branch lines go on below it", () => {
  const open = new Set([...startOpen(index), "Line/Frame:1"]);
  const lines = Object.fromEntries(visibleRows(index, open).map((row) => [row.label, row.lines]));
  // The top row hangs from nothing. Frame has Motor below it, and Motor is the last child.
  expect(lines["Line"]).toEqual([]);
  expect(lines["Frame:1"]).toEqual([true]);
  expect(lines["Motor:1"]).toEqual([false]);
  // Inside Frame, the line of the level above still runs down to Motor.
  expect(lines["Leg 870"]).toEqual([true, true]);
  expect(lines["Rail:1"]).toEqual([true, false]);
});

test("says which rows to open to show a part: every level above, and the row of its copies", () => {
  const keys = rowsAbove(index, "Line/Frame:1/Leg 870:2");
  expect(shown(new Set(keys))).toContain("      Leg 870:2");
  expect(rowsAbove(index, "Line/Motor:1")).toEqual(["Line"]);
  expect(rowsAbove(index, "Line")).toEqual([]);
  expect(rowsAbove(index, "Line/Nothing:1")).toEqual([]);
});

test("a search keeps what it finds and every level above it, opened", () => {
  const { keep, found } = findRows(index, (node) => node.name.includes("Rail"));
  expect(found).toBe(1);
  expect(shown(startOpen(index), keep)).toEqual(["Line", "  Frame:1", "    Rail:1"]);
});

test("a search leaves a row of copies as it was, and opens it to only the copies it finds", () => {
  const { keep } = findRows(index, (node) => node.name === "Leg 870:2");
  expect(shown(startOpen(index), keep)).toEqual(["Line", "  Frame:1", "    Leg 870"]);
  const copies = visibleRows(index, startOpen(index), keep).find((row) => row.path === null)!;
  expect(shown(new Set([...startOpen(index), copies.key]), keep)).toEqual(["Line", "  Frame:1", "    Leg 870", "      Leg 870:2"]);
});

test("names every row that opens inside a row, itself first", () => {
  const copies = visibleRows(index, new Set([...startOpen(index), "Line/Frame:1"])).find((row) => row.copies === 2)!;
  expect(rowsBelow(index, "Line")).toEqual(["Line", "Line/Frame:1", copies.key]);
  expect(rowsBelow(index, copies.key)).toEqual([copies.key]);
  expect(rowsBelow(index, "Line/Motor:1")).toEqual([]);
});
