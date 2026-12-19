// Builds the desktop app's private Python into .cache/bundle: a copy of the standalone Python that
// uv installed for this repo, with only the worker and the tool box in it, at the versions in uv.lock.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const repo = path.join(import.meta.dirname, "..", "..");
const cache = path.join(import.meta.dirname, ".cache");
const target = path.join(cache, "bundle", "python");
const windows = process.platform === "win32";
const run = (program, args) => execFileSync(program, args, { cwd: repo, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });

// The Python under the repo's .venv: a standalone build, so it still runs from another folder.
const venvPython = path.join(repo, ".venv", windows ? "Scripts/python.exe" : "bin/python");
const base = run(venvPython, ["-c", "import sys; print(sys.base_prefix)"]).trim();

rmSync(target, { recursive: true, force: true });
cpSync(base, target, { recursive: true, verbatimSymlinks: true });

// The worker and the tool box as built packages (wheels), so the copy never links back to the repo.
const wheels = path.join(cache, "wheels");
rmSync(wheels, { recursive: true, force: true });
for (const name of ["kinemate-worker", "kinemate-toolbox"]) run("uv", ["build", "--package", name, "--wheel", "--out-dir", wheels]);

// Their packages at the versions in uv.lock; the two local ones come from the wheels instead.
// VTK comes in only because OpenCascade lists it, and brings matplotlib, Pillow and more that our
// code never uses. So the list leaves out what comes only through VTK: a package our own code adds
// is in the list again, even one VTK also uses. VTK itself goes in alone, and trimVtk cuts it down.
const exported = (prune) => run("uv", ["export", "--package", "kinemate-toolbox", "--frozen", "--no-dev", "--no-hashes", "--no-emit-workspace", ...prune]);
const list = path.join(cache, "python-packages.txt");
writeFileSync(list, exported(["--prune", "vtk"]));
const vtk = exported([]).split("\n").find((line) => line.startsWith("vtk=="));
const python = path.join(target, windows ? "python.exe" : "bin/python3");
const built = readdirSync(wheels).filter((f) => f.endsWith(".whl")).map((f) => path.join(wheels, f));
const install = (...args) => execFileSync("uv", ["pip", "install", "--python", python, "--break-system-packages", "--no-deps", ...args], { cwd: repo, stdio: "inherit" });
install("-r", list, ...built);
install(vtk);
const site = run(python, ["-c", "import sysconfig; print(sysconfig.get_paths()['purelib'])"]).trim();
if (process.platform === "darwin") trimVtk(site);

// The file shapes the worker and the tool box check against, inside the installed worker, where
// shapes.py looks first. Every AI starts the tool box with this Python, so it finds them too.
cpSync(path.join(repo, "packages", "schema", "json"), path.join(site, "kinemate_worker", "schemas"), { recursive: true });

checkWorks();

/**
 * Keeps only the VTK libraries OpenCascade links to, and the ones those link to in turn, as otool
 * lists them: about half of VTK. A new OpenCascade that needs another one keeps it on its own.
 * macOS only for now: Windows keeps all of VTK.
 */
function trimVtk(site) {
  const libs = path.join(site, "vtkmodules", ".dylibs");
  const vtkLibs = new Set(readdirSync(libs));
  const ocp = path.join(site, "OCP");
  const todo = [
    ...readdirSync(ocp).filter((f) => f.endsWith(".so")).map((f) => path.join(ocp, f)),
    ...readdirSync(path.join(ocp, ".dylibs")).map((f) => path.join(ocp, ".dylibs", f)),
  ];
  const needed = new Set();
  for (let file = todo.pop(); file; file = todo.pop()) {
    for (const line of run("otool", ["-L", file]).split("\n").slice(1)) {
      const name = path.basename(line.trim().split(" ")[0]);
      if (vtkLibs.has(name) && !needed.has(name)) {
        needed.add(name);
        todo.push(path.join(libs, name));
      }
    }
  }
  for (const name of vtkLibs) if (!needed.has(name)) rmSync(path.join(libs, name));
  // VTK's own Python code: OpenCascade loads only its libraries.
  for (const entry of readdirSync(path.join(site, "vtkmodules"))) if (entry !== ".dylibs") rmSync(path.join(site, "vtkmodules", entry), { recursive: true });
  rmSync(path.join(site, "vtk.py"), { force: true });
}

/**
 * Proves the finished Python works alone, cut off from the repo: it imports every module of the
 * worker and the tool box, and turns the test conveyor into a 3D model. Something the trimming took
 * away, or a package our code uses without listing it, fails the build here with its name.
 */
function checkWorks() {
  const alone = { cwd: tmpdir(), env: { PYTHONUTF8: "1", SYSTEMROOT: process.env.SYSTEMROOT ?? "" }, encoding: "utf8" };
  const everyModule = [
    "import importlib, pkgutil, kinemate_worker, kinemate_toolbox",
    "for p in (kinemate_worker, kinemate_toolbox):",
    "    for m in pkgutil.walk_packages(p.__path__, p.__name__ + '.'):",
    "        if not m.name.endswith('__main__'): importlib.import_module(m.name)",
  ].join("\n");
  execFileSync(python, ["-I", "-c", everyModule], alone);

  run("uv", ["run", "kinemate-make-test-machine", "conveyor"]);
  const job = mkdtempSync(path.join(tmpdir(), "kinemate-check-"));
  const step = path.join(repo, ".cache", "test-machines", "test-conveyor.step");
  const request = { format: 1, job: "process", step, out: job, sha256: "0".repeat(64), recipe: 1, reopen: path.join(job, "reopen.xbf") };
  writeFileSync(path.join(job, "request.json"), JSON.stringify(request));
  execFileSync(python, ["-I", "-m", "kinemate_worker", job], alone);
  if (!existsSync(path.join(job, "raw.glb"))) throw new Error("The private Python ran the test conveyor but made no 3D model.");
  rmSync(job, { recursive: true });
  console.log("The private Python works alone: every module imports and the test conveyor processes.");
}
