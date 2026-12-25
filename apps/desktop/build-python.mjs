// Builds the desktop app's private Python into .cache/bundle: a copy of the standalone Python that
// uv installed for this repo, with only the worker and the tool box in it, at the versions in uv.lock.
import { execFileSync } from "node:child_process";
import { cpSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { ALONE, EVERY_MODULE, processConveyor, pythonIn } from "./python-check.mjs";
import { building } from "./same-code.mjs";

const repo = path.join(import.meta.dirname, "..", "..");
const cache = path.join(import.meta.dirname, ".cache");
const target = path.join(cache, "bundle", "python");
const windows = process.platform === "win32";
const run = (program, args) => execFileSync(program, args, { cwd: repo, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });

// The Python under the repo's .venv: a standalone build, so it still runs from another folder.
const venvPython = path.join(repo, ".venv", windows ? "Scripts/python.exe" : "bin/python");
const base = run(venvPython, ["-c", "import sys; print(sys.base_prefix)"]).trim();

const done = building("python");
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
const python = pythonIn(path.join(cache, "bundle"));
const built = readdirSync(wheels).filter((f) => f.endsWith(".whl")).map((f) => path.join(wheels, f));
const install = (...args) => execFileSync("uv", ["pip", "install", "--python", python, "--break-system-packages", "--no-deps", ...args], { cwd: repo, stdio: "inherit" });
install("-r", list, ...built);
install(vtk);
const site = run(python, ["-c", "import sysconfig; print(sysconfig.get_paths()['purelib'])"]).trim();
trimVtk(site);

// The file shapes the worker and the tool box check against, inside the installed worker, where
// shapes.py looks first. Every AI starts the tool box with this Python, so it finds them too.
cpSync(path.join(repo, "packages", "schema", "json"), path.join(site, "kinemate_worker", "schemas"), { recursive: true });

sealPython();
checkWorks();
done();

/**
 * Keeps only the VTK libraries OpenCascade loads, and the ones those load in turn: about a quarter of
 * VTK. A new OpenCascade that needs another one keeps it on its own. VTK's Python code goes, since
 * OpenCascade loads only its libraries. macOS keeps them in vtkmodules/.dylibs, Windows in vtk.libs.
 */
function trimVtk(site) {
  const mac = process.platform === "darwin";
  const filesIn = (folder, keep = () => true) => readdirSync(folder).filter(keep).map((name) => path.join(folder, name));
  const vtk = path.join(site, "vtkmodules");
  const libs = mac ? path.join(vtk, ".dylibs") : path.join(site, "vtk.libs");
  const ocp = path.join(site, "OCP");
  const vtkLibs = new Map(readdirSync(libs).map((name) => [name.toLowerCase(), name]));
  const todo = [...filesIn(ocp, (name) => /\.(?:so|pyd)$/.test(name)), ...filesIn(mac ? path.join(ocp, ".dylibs") : path.join(site, "cadquery_ocp.libs"))];
  const needed = new Set();
  for (let file = todo.pop(); file; file = todo.pop()) {
    for (const used of librariesUsedBy(file)) {
      const name = vtkLibs.get(used.toLowerCase());
      if (name && !needed.has(name)) {
        needed.add(name);
        todo.push(path.join(libs, name));
      }
    }
  }
  for (const name of vtkLibs.values()) if (!needed.has(name)) rmSync(path.join(libs, name));
  for (const entry of filesIn(vtk)) if (entry !== libs) rmSync(entry, { recursive: true });
  rmSync(path.join(site, "vtk.py"), { force: true });
  console.log(`VTK keeps ${needed.size} of its ${vtkLibs.size} libraries.`);
}

/**
 * The names of the libraries a file loads. macOS lists them with otool. On Windows they stand in the
 * file's import list as plain names, so any DLL name in it counts: one too many only keeps a file.
 */
function librariesUsedBy(file) {
  if (process.platform === "darwin") return run("otool", ["-L", file]).split("\n").slice(1).map((line) => path.basename(line.trim().split(" ")[0]));
  return readFileSync(file, "latin1").match(/[\w.+-]+\.dll/gi) ?? [];
}

/**
 * The private Python sits inside the signed app, and a file written there breaks the app's seal, so
 * macOS refuses to open it again. Every module is compiled now, in a form Python trusts without
 * looking at the source, and Python is told never to write what it compiles, whoever starts it.
 */
function sealPython() {
  writeFileSync(path.join(site, "sitecustomize.py"), "import sys\n\nsys.dont_write_bytecode = True\n");
  run(python, ["-I", "-m", "compileall", "-q", "-f", "-j", "0", "--invalidation-mode", "unchecked-hash", path.dirname(site)]);
}

/**
 * Proves the finished Python works alone, cut off from the repo: it imports every module of the
 * worker and the tool box, and turns the test conveyor into a 3D model. Something the trimming took
 * away, or a package our code uses without listing it, fails the build here with its name.
 */
function checkWorks() {
  execFileSync(python, ["-I", "-c", EVERY_MODULE], ALONE);
  run("uv", ["run", "kinemate-make-test-machine", "conveyor"]);
  rmSync(processConveyor(python), { recursive: true });
  console.log("The private Python works alone: every module imports and the test conveyor processes.");
}
