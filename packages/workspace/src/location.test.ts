import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { isNetworkPath, isOnNetwork } from "./location.ts";

describe("isOnNetwork", () => {
  const mapped = new Set(["Z"]);

  it("counts a Windows share, a mapped drive in any case and a Mac volume as a network drive", () => {
    expect(isOnNetwork("\\\\server\\share\\Line.kinemate", mapped)).toBe(true);
    expect(isOnNetwork("Z:\\Lines\\Line.kinemate", mapped)).toBe(true);
    expect(isOnNetwork("z:\\Lines\\Line.kinemate", mapped)).toBe(true);
    expect(isOnNetwork("/Volumes/Share/Line.kinemate", mapped)).toBe(true);
  });

  it("counts a drive that isn't mapped and the home folder as this computer", () => {
    expect(isOnNetwork("C:\\Users\\Ali\\Line.kinemate", mapped)).toBe(false);
    expect(isOnNetwork(path.join(os.homedir(), "Documents"), mapped)).toBe(false);
  });
});

describe("isNetworkPath", () => {
  it("counts ~/Documents as this computer", async () => {
    expect(await isNetworkPath(path.join(os.homedir(), "Documents"))).toBe(false);
  });
});
