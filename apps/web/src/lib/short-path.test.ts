import { describe, expect, it } from "vitest";
import { shortPath } from "./short-path";

describe("shortPath", () => {
  it("keeps where a long path starts and its last two folders", () => {
    expect(shortPath("~/orca/workspaces/kinemate/cells")).toBe("~/…/kinemate/cells");
    expect(shortPath("/Volumes/Projects/2026/Line 4/cells")).toBe("/…/Line 4/cells");
    expect(shortPath("C:\\Users\\ana\\Documents\\Jobs\\2026")).toBe("C:\\…\\Jobs\\2026");
    expect(shortPath("\\\\server\\projects\\2026\\Line 4\\cells")).toBe("\\\\server\\…\\Line 4\\cells");
  });

  it("leaves a short path as it is", () => {
    for (const path of ["~", "~/Documents", "~/Documents/Kinemate/Jobs", "C:\\Jobs", "\\\\server\\projects"]) expect(shortPath(path)).toBe(path);
  });
});
