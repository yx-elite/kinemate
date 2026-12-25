import type { TreeNode } from "@kinemate/schema";
import { expect, it } from "vitest";
import { leftOutOf } from "./use-leave-out";

const node = (path: string, kind: TreeNode["kind"] = "part"): TreeNode => ({ path, name: path.split("/").at(-1)!, parent: path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : null, design: path.replace(/:\d+$/, ""), kind });
const nodes = [node("Cell", "assembly"), node("Cell/Post:1"), node("Cell/Post:2"), node("Cell/Guard:1", "assembly"), node("Cell/Guard:1/Door:1"), node("Cell/Guard:1/Mesh:1"), node("Cell/Guard:1/Mesh:2")];

it("names the parts that stay out, the biggest first and copies in one row, and counts them", () => {
  const { rows, count, any } = leftOutOf(nodes, ["Cell/Post:1", "Cell/Post:2", "Cell/Guard:1"]);
  expect(rows.map(({ label, amount }) => [label, amount])).toEqual([["Guard:1", "3"], ["Post", "×2"]]);
  expect([count, any]).toEqual([5, true]);
});

it("leaves out nothing for a part this STEP file doesn't have", () => {
  expect(leftOutOf(nodes, ["Cell/Gone:1"])).toEqual({ rows: [], count: 0, any: false });
});

it("never says that nothing stays out only because the names aren't there", () => {
  expect(leftOutOf(undefined, ["Cell/Guard:1"])).toEqual({ rows: [], count: undefined, any: true });
  expect(leftOutOf(undefined, []).any).toBe(false);
});
