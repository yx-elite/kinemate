import { expect, test } from "vitest";
import { indexParts, named } from "./part-fates.ts";
import { block, listOf } from "./test-parts.ts";

test("a sub-assembly that stands for its parts is named once, without one of them beside it", () => {
  const paths = ["Cell/Rack/A/1", "Cell/Rack/A/2", "Cell/Rack/A/3", "Cell/Rack/B/1", "Cell/Rack/B/2", "Cell/Base", "Cell/Post", "Cell/Lid", "Cell/Door", "Cell/Foot"];
  const index = indexParts(listOf(paths.map((path, at) => ({ path, shape: block([10, 20, 30]), at: [at * 100, 0, 0] }))));
  // More than half of the rack, but only a third of A.
  expect(named(["Cell/Rack/A/1", "Cell/Rack/B/1", "Cell/Rack/B/2"], index, { most: true })).toEqual(["Cell/Rack"]);
  expect(named(["Cell/Rack/A/1", "Cell/Rack/B/1", "Cell/Rack/B/2"], index)).toEqual(["Cell/Rack/B", "Cell/Rack/A/1"]);
});
