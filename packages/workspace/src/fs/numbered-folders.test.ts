import { describe, expect, it } from "vitest";
import { numbered } from "./numbered-folders.ts";

describe("numbered", () => {
  it("orders by number, not by name, and skips names that don't follow the pattern", () => {
    const names = ["v999", "v1000", "v002", "version.json", "v", "v01a", ".importing-x"];
    expect(numbered(names, { prefix: "v", width: 3 }).map(({ name }) => name)).toEqual(["v1000", "v999", "v002"]);
  });
});
