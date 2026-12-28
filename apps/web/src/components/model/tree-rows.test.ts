import type { Belt, Group, TreeNode } from "@kinemate/schema";
import { expect, test } from "vitest";
import { findRows, indexTree, moverKinds, rowEnds, rowsAbove, rowsBelow, startOpen, stuckRows, visibleRows } from "./tree-rows";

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

test("counts the parts inside a sub-assembly, but not for a top one that stands alone", () => {
  const inside = Object.fromEntries(visibleRows(index, new Set([...startOpen(index), "Line/Frame:1"])).map((row) => [row.label, row.inside]));
  expect(inside).toEqual({ Line: 0, "Frame:1": 3, "Leg 870": 0, "Rail:1": 0, "Motor:1": 0 });
  const two = indexTree([node("A", "#1", "assembly"), node("A/One:1", "#2"), node("B", "#3", "assembly"), node("B/Two:1", "#4"), node("B/Three:1", "#5")]);
  expect(visibleRows(two, new Set()).map((row) => row.inside)).toEqual([1, 2]);
});

/** A frame with four screws of two kinds and a washer among its parts, and a bag of nothing but screws. */
const bolted = [
  ...nodes.slice(0, 3),
  node("Line/Frame:1/M8:1", "#8"),
  node("Line/Frame:1/M8:2", "#8"),
  node("Line/Frame:1/Rail:1", "#4"),
  node("Line/Frame:1/Washer:1", "#9"),
  node("Line/Bag:1", "#6", "assembly"),
  node("Line/Bag:1/M8:3", "#8"),
  node("Line/Bag:1/M6:1", "#7"),
];
const few = indexTree(bolted, new Set(bolted.filter((at) => /M\d|Washer/.test(at.name)).map((at) => at.path)));
const rowsOf = (open: Iterable<string>, keep?: Set<string>) => visibleRows(few, new Set(open), keep);
const words = (open: Iterable<string>, keep?: Set<string>) => rowsOf(open, keep).map((row) => `${"  ".repeat(row.depth)}${row.label}${row.copies > 1 ? ` ×${row.copies}` : ""}`);

test("gathers the fasteners of one parent in a row at its end", () => {
  const open = ["Line", "Line/Frame:1", "Line/Bag:1"];
  // The bag holds nothing else, so its screws stand as they are.
  expect(words(open)).toEqual(["Line", "  Frame:1", "    Leg 870:1", "    Rail:1", "    Fasteners ×3", "  Bag:1", "    M8:3", "    M6:1"]);
  const row = rowsOf(open).find((at) => at.fasteners)!;
  expect(row).toMatchObject({ path: null, canOpen: true, paths: ["Line/Frame:1/M8:1", "Line/Frame:1/M8:2", "Line/Frame:1/Washer:1"] });
  expect(words([...open, row.key])).toEqual(["Line", "  Frame:1", "    Leg 870:1", "    Rail:1", "    Fasteners ×3", "      M8 ×2", "      Washer:1", "  Bag:1", "    M8:3", "    M6:1"]);
});

test("opens the fasteners row to show a fastener, and a whole branch with it", () => {
  const above = rowsAbove(few, "Line/Frame:1/M8:2");
  expect(words(above)).toContain("        M8:2");
  const fasteners = rowsOf(above).find((row) => row.fasteners)!;
  const copies = rowsOf(above).find((row) => row.copies === 2)!;
  expect(rowsBelow(few, "Line/Frame:1")).toEqual(["Line/Frame:1", fasteners.key, copies.key]);
  expect(rowsBelow(few, fasteners.key)).toEqual([fasteners.key, copies.key]);
  expect(rowsBelow(few, copies.key)).toEqual([copies.key]);
});

test("a part stands under more rows once it is known to be a fastener", () => {
  const before = rowsAbove(indexTree(bolted), "Line/Frame:1/M8:2");
  const more = rowsAbove(few, "Line/Frame:1/M8:2").filter((key) => !before.includes(key));
  expect(more).toEqual([rowsOf(["Line", "Line/Frame:1"]).find((row) => row.fasteners)!.key]);
});

test("a search shows a fastener among the rows, with no row to open first", () => {
  const { keep } = findRows(few, (at) => at.name === "Washer:1");
  expect(words(["Line"], keep)).toEqual(["Line", "  Frame:1", "    Washer:1"]);
});

test("knows where the rows inside each row end", () => {
  // Line, Frame, Leg, Rail, Fasteners, Bag, M8, M6
  expect(rowEnds(rowsOf(["Line", "Line/Frame:1", "Line/Bag:1"]))).toEqual([8, 5, 3, 4, 5, 8, 7, 8]);
  expect(rowEnds([])).toEqual([]);
});

test("the rows above the first one in sight stay on top, and the last row inside pushes its parent out", () => {
  const rows = rowsOf(["Line", "Line/Frame:1", "Line/Bag:1"]);
  const stuck = (top: number) => stuckRows(rows, rowEnds(rows), top, 10).map(({ at, y }) => `${rows[at].label} ${y}`);
  expect(stuck(0)).toEqual([]);
  expect(stuck(1)).toEqual(["Line 0", "Frame:1 10"]);
  expect(stuck(25)).toEqual(["Line 0", "Frame:1 10"]);
  // The frame's last row ends at 50: from 30 on it takes the frame's row with it.
  expect(stuck(35)).toEqual(["Line 0", "Frame:1 5"]);
  // Then the bag, whose own row is at 50, takes its place.
  expect(stuck(41)).toEqual(["Line 0", "Bag:1 10"]);
  expect(stuck(75)).toEqual(["Line -5"]);
});

test("says what moves the parts a belt or group names, and nothing for those inside them", () => {
  const groups = [{ kind: "slide", parts: ["Line/Frame:1"] }, { kind: "turn", parts: ["Line/Motor:1", "Line/Frame:1"] }] as Group[];
  const belts = [{ parts: ["Line/Belt:1"] }] as Belt[];
  const kindOf = moverKinds({ belts, groups });
  expect(["Line/Frame:1", "Line/Motor:1", "Line/Belt:1", "Line/Frame:1/Rail:1", "Line"].map(kindOf)).toEqual(["slide", "turn", "belt", undefined, undefined]);
  expect(moverKinds(null)("Line")).toBeUndefined();
});

test("sets parentAt and fastenerAt indices accurately and matches linear stuckRows on a wide nested tree", () => {
  const open = ["Line", "Line/Frame:1", "Line/Bag:1"];
  const fastenersRow = rowsOf(open).find((row) => row.fasteners)!;
  const expanded = rowsOf([...open, fastenersRow.key]);
  const fIndex = expanded.findIndex((row) => row.fasteners);
  expect(expanded[0].parentAt).toBe(-1);
  expect(expanded[0].fastenerAt).toBe(-1);
  for (let i = 1; i < expanded.length; i++) {
    expect(expanded[expanded[i].parentAt].key).toBe(expanded[i].parent);
  }
  const insideFasteners = expanded.filter((row) => row.parent === fastenersRow.key);
  expect(insideFasteners.length).toBeGreaterThan(0);
  expect(insideFasteners.every((row) => row.fastenerAt === fIndex)).toBe(true);
  expect(expanded.filter((row) => row.parent !== fastenersRow.key).every((row) => row.fastenerAt === -1)).toBe(true);

  // Build a wider nested tree and compare O(depth) stuckRows against the reference linear scan at every offset.
  const wideNodes: TreeNode[] = [node("Root", "#r", "assembly")];
  const openAll = new Set(["Root"]);
  for (let g = 0; g < 12; g++) {
    const sub = `Root/Sub${g}:1`;
    wideNodes.push(node(sub, `#s${g}`, "assembly"));
    openAll.add(sub);
    for (let p = 0; p < 20; p++) wideNodes.push(node(`${sub}/Part${p}:1`, `#p${g}-${p}`));
  }
  const wideRows = visibleRows(indexTree(wideNodes), openAll);
  const wideEnds = rowEnds(wideRows);
  const stuckLinear = (scrollY: number, rowHeight: number) => {
    const out: { at: number; y: number }[] = [];
    if (scrollY <= 0) return out;
    let lo = 0;
    let hi = wideRows.length;
    for (;;) {
      const level = out.length;
      const idx = Math.floor((scrollY + level * rowHeight) / rowHeight);
      if (idx >= hi) return out;
      let cursor = Math.min(idx, wideRows.length - 1);
      while (cursor > lo && wideRows[cursor].depth > level) cursor--;
      const row = wideRows[cursor];
      if (row.depth !== level || !row.open || cursor * rowHeight >= scrollY + level * rowHeight) return out;
      out.push({ at: cursor, y: Math.min(level * rowHeight, wideEnds[cursor] * rowHeight - scrollY - rowHeight) });
      lo = cursor + 1;
      hi = wideEnds[cursor];
    }
  };
  for (let top = 0; top < wideRows.length * 10; top += 13) {
    expect(stuckRows(wideRows, wideEnds, top, 10)).toEqual(stuckLinear(top, 10));
  }
});
