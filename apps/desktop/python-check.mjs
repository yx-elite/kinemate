import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

// Shared by the build of the private Python and the app check: how to find it in a bundle, and how
// to prove it works alone.

/** The private Python in a bundle folder. */
export const pythonIn = (bundle) => path.join(bundle, "python", process.platform === "win32" ? "python.exe" : "bin/python3");

// Python that imports every module of the worker and the tool box, so a package one of them uses but
// the desktop app's private Python lacks fails with its name.
export const EVERY_MODULE = [
  "import importlib, pkgutil, kinemate_worker, kinemate_toolbox",
  "for p in (kinemate_worker, kinemate_toolbox):",
  "    for m in pkgutil.walk_packages(p.__path__, p.__name__ + '.'):",
  "        if not m.name.endswith('__main__'): importlib.import_module(m.name)",
].join("\n");

/** The private Python sees nothing but itself: no folder of ours, no settings and no other Python. */
export const ALONE = { cwd: tmpdir(), env: { PYTHONUTF8: "1", SYSTEMROOT: process.env.SYSTEMROOT ?? "" }, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] };

/** The test conveyor's STEP file. `uv run kinemate-make-test-machine conveyor` builds it. */
export const CONVEYOR = path.join(import.meta.dirname, "..", "..", ".cache", "test-machines", "test-conveyor.step");

/** Processes the test conveyor with this Python, as the app does. Gives the job folder that holds raw.glb. */
export function processConveyor(python) {
  const job = mkdtempSync(path.join(tmpdir(), "kinemate-check-"));
  const request = { format: 1, job: "process", step: CONVEYOR, out: job, sha256: "0".repeat(64), recipe: 1, reopen: path.join(job, "reopen.xbf") };
  writeFileSync(path.join(job, "request.json"), JSON.stringify(request));
  execFileSync(python, ["-I", "-m", "kinemate_worker", job], ALONE);
  if (!existsSync(path.join(job, "raw.glb"))) throw new Error("The private Python ran the test conveyor but made no 3D model.");
  return job;
}
