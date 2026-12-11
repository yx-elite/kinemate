import type { TreeNode } from "@kinemate/schema";
import { expect, test } from "vitest";
import { childrenIn, groupHidden, hiddenParts, hide, hideIn, isHidden, NOTHING_HIDDEN, parseHidden, show, showIn } from "./hidden-parts";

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
const hides = (hidden: string[]) => (path: string) => isHidden(new Set(hidden), path);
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
  expect(hiddenParts(hides(next), nodes)).toBe(3);
});

test("counts the hidden parts, not the sub-assemblies", () => {
  expect(hiddenParts(hides(["Line/Frame:1"]), nodes)).toBe(4);
  expect(hiddenParts(hides([]), nodes)).toBe(0);
});

test("nothing kept, or something that isn't what Kinemate keeps, hides the fasteners and nothing else", () => {
  const first = { hidden: [], shown: [], fasteners: "hidden" };
  expect(parseHidden(null)).toEqual(first);
  expect(parseHidden("{")).toEqual(first);
  expect(parseHidden('{"hidden":3,"fasteners":"maybe"}')).toEqual(first);
  // A plain list is what an older Kinemate kept: the parts hidden by hand.
  expect(parseHidden('["Line/Motor:1", 3]')).toEqual({ ...first, hidden: ["Line/Motor:1"] });
  expect(parseHidden(JSON.stringify(NOTHING_HIDDEN))).toEqual(NOTHING_HIDDEN);
});

const legs = ["Line/Frame:1/Leg:1", "Line/Frame:1/Leg:2"];

test("the fasteners hide as a group until they are shown, and come back one by one or with their sub-assembly", () => {
  const first = parseHidden(null);
  expect(groupHidden(first, legs)).toEqual(legs);
  expect(groupHidden({ ...first, fasteners: "shown" }, legs)).toEqual([]);
  const oneBack = showIn(first, ["Line/Frame:1/Leg:2"], legs, children);
  expect(groupHidden(oneBack, legs)).toEqual(["Line/Frame:1/Leg:1"]);
  expect(oneBack.hidden).toEqual([]);
  expect(groupHidden(showIn(first, ["Line/Frame:1"], legs, children), legs)).toEqual([]);
  // Showing a part that is no fastener remembers nothing about fasteners.
  expect(showIn({ ...first, hidden: ["Line/Motor:1"] }, ["Line/Motor:1"], legs, children)).toEqual(first);
});

test("hiding a fastener brought back puts it back in its group, and hiding another part hides it by hand", () => {
  const oneBack = showIn(parseHidden(null), ["Line/Frame:1/Leg:2"], legs, children);
  const again = hideIn(oneBack, ["Line/Frame:1/Leg:2"], legs);
  expect(again).toEqual(parseHidden(null));
  expect(hideIn(oneBack, ["Line/Motor:1"], legs)).toEqual({ ...oneBack, hidden: ["Line/Motor:1"] });
  // With the group shown, a fastener hidden by hand stays hidden when the group shows again.
  expect(hideIn(NOTHING_HIDDEN, ["Line/Frame:1/Leg:1"], legs)).toEqual({ ...NOTHING_HIDDEN, hidden: ["Line/Frame:1/Leg:1"] });
});

test("hides and shows a row of 16,000 copies at once without holding the page", () => {
  const parent = "Line/Frame:1";
  const bolts = Array.from({ length: 16_000 }, (_, at) => `${parent}/Bolt M8x20:${at + 1}`);
  const row = childrenIn([node("Line", "assembly"), node(parent, "assembly"), ...bolts.map((path) => node(path))]);
  const started = performance.now();
  expect(show(hide([], bolts), bolts, row)).toEqual([]);
  expect(show(hide([], [parent]), bolts.slice(1), row)).toEqual([bolts[0]]);
  expect(performance.now() - started).toBeLessThan(500);
});

test("brings back and hides again a row of 16,000 fasteners at once without holding the page", () => {
  const bolts = Array.from({ length: 16_000 }, (_, at) => `Line/Frame:1/Bolt M8x20:${at + 1}`);
  const started = performance.now();
  const back = showIn(parseHidden(null), bolts, bolts, children);
  expect(groupHidden(back, bolts)).toEqual([]);
  expect(groupHidden(hideIn(back, bolts, bolts), bolts)).toHaveLength(bolts.length);
  expect(performance.now() - started).toBeLessThan(500);
});
