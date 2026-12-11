import type { TreeNode } from "@kinemate/schema";
import { expect, test } from "vitest";
import { childrenIn, hiddenParts, hide, isHidden, parseHidden, show } from "./hidden-parts";

const node = (path: string, kind: TreeNode["kind"] = "part"): TreeNode => {
  const at = path.lastIndexOf("/");
  return { path, name: path.slice(at + 1), parent: at < 0 ? null : path.slice(0, at), design: path, kind };
};

const nodes = [
  node("Line", "assembly"),
  node("Line/Frame:1", "assembly"),
  node("Line/Frame:1/Leg:1"),
  node("Line/Frame:1/Leg:2"),
  node("Line/Frame:1/Feet:1", "assembly"),
  node("Line/Frame:1/Feet:1/Foot:1"),
  node("Line/Frame:1/Feet:1/Foot:2"),
  node("Line/Motor:1"),
  node("Line/Motor:10"),
];
const children = childrenIn(nodes);
const hiddenOf = (hidden: string[]) => nodes.filter((part) => isHidden(new Set(hidden), part.path)).map((part) => part.path);

test("a hidden sub-assembly hides every part inside it, and nothing beside it", () => {
  expect(hiddenOf(["Line/Frame:1"])).toEqual(["Line/Frame:1", "Line/Frame:1/Leg:1", "Line/Frame:1/Leg:2", "Line/Frame:1/Feet:1", "Line/Frame:1/Feet:1/Foot:1", "Line/Frame:1/Feet:1/Foot:2"]);
  // A name that only starts the same is another part.
  expect(hiddenOf(["Line/Motor:1"])).toEqual(["Line/Motor:1"]);
});

test("hiding a sub-assembly takes in the parts inside it that were hidden before", () => {
  expect(hide(["Line/Frame:1/Leg:1", "Line/Motor:1"], ["Line/Frame:1"])).toEqual(["Line/Motor:1", "Line/Frame:1"]);
  // A part already hidden by its sub-assembly changes nothing.
  expect(hide(["Line/Frame:1"], ["Line/Frame:1/Leg:1"])).toEqual(["Line/Frame:1"]);
});

test("showing a sub-assembly shows every part inside it", () => {
  expect(show(["Line/Frame:1/Leg:1", "Line/Frame:1/Feet:1", "Line/Motor:1"], ["Line/Frame:1"], children)).toEqual(["Line/Motor:1"]);
});

test("a part inside a hidden sub-assembly comes back alone, and the parts beside it stay hidden", () => {
  const next = show(["Line/Frame:1"], ["Line/Frame:1/Feet:1/Foot:2"], children);
  expect(hiddenOf(next)).toEqual(["Line/Frame:1/Leg:1", "Line/Frame:1/Leg:2", "Line/Frame:1/Feet:1/Foot:1"]);
  expect(hiddenParts(new Set(next), nodes)).toBe(3);
});

test("counts the hidden parts, not the sub-assemblies", () => {
  expect(hiddenParts(new Set(["Line/Frame:1"]), nodes)).toBe(4);
  expect(hiddenParts(new Set(), nodes)).toBe(0);
});

test("a kept list that isn't one hides nothing", () => {
  expect(parseHidden('["Line/Motor:1", 3]')).toEqual(["Line/Motor:1"]);
  expect(parseHidden("{")).toEqual([]);
  expect(parseHidden('{"a":1}')).toEqual([]);
  expect(parseHidden(null)).toEqual([]);
});
