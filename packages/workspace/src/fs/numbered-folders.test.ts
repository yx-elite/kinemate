import { mkdir } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { tempFolder } from "../test-helpers.ts";
import { createNextNumberedFolder, numbered } from "./numbered-folders.ts";

describe("createNextNumberedFolder", () => {
  it("follows rev99 with rev100, and gives 20 callers at once 20 different numbers", async () => {
    const parent = await tempFolder("numbered");
    await mkdir(path.join(parent, "rev99"));
    const names = await Promise.all(Array.from({ length: 20 }, () => createNextNumberedFolder({ parent, prefix: "rev", width: 2 })));
    expect(new Set(names).size).toBe(20);
    expect(names).toContain("rev100");
    expect(names).not.toContain("rev99");
  });
});

describe("numbered", () => {
  it("orders by number, not by name, and skips names that don't follow the pattern", () => {
    const names = ["v999", "v1000", "v002", "version.json", "v", "v01a", ".importing-x"];
    expect(numbered(names, { prefix: "v", width: 3 }).map(({ name }) => name)).toEqual(["v1000", "v999", "v002"]);
  });
});
