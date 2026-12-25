import { cpSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { halvesToBuild, pythonCode } from "./same-code.mjs";

const REPO = path.join(import.meta.dirname, "..", "..");
const folders: string[] = [];
afterEach(() => folders.splice(0).forEach((folder) => rmSync(folder, { recursive: true, force: true })));

/** A copy of the Python code, to change one file in. */
function copy() {
  const folder = mkdtempSync(path.join(tmpdir(), "kinemate-same-code-"));
  folders.push(folder);
  for (const name of ["apps/worker", "apps/toolbox", "packages/schema/json", "uv.lock", "apps/desktop/build-python.mjs"]) cpSync(path.join(REPO, name), path.join(folder, name), { recursive: true });
  return folder;
}

describe("before the app starts from the code", () => {
  it("builds only what is older than the code", () => {
    expect(halvesToBuild({ web: "new", python: "old", now: "new" })).toEqual(["python"]);
    expect(halvesToBuild({ web: "old", python: "new", now: "new" })).toEqual(["web"]);
    expect(halvesToBuild({ web: "older", python: "old", now: "new" })).toEqual(["web", "python"]);
    // Nothing was ever built, or the last build failed.
    expect(halvesToBuild({ web: undefined, python: undefined, now: "new" })).toEqual(["web", "python"]);
  });

  it("leaves two halves from the same code alone, also when the code went on since", () => {
    expect(halvesToBuild({ web: "old", python: "old", now: "new" })).toEqual([]);
  });

  it("knows the Python code by what is in its files, not by their dates", () => {
    const folder = copy();
    const file = path.join(folder, "apps/toolbox/src/kinemate_toolbox/run_folder.py");
    expect(pythonCode(folder)).toBe(pythonCode());
    utimesSync(file, 1, 1);
    expect(pythonCode(folder)).toBe(pythonCode());
    writeFileSync(file, "# changed\n");
    expect(pythonCode(folder)).not.toBe(pythonCode());
  });
});
