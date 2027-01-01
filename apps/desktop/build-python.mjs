// Builds the desktop app's private Python into .cache/bundle: a copy of the standalone Python that
// uv installed for this repo, with only the worker and the tool box in it, at the versions in uv.lock.
import { execFileSync } from "node:child_process";
import { cpSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { leaveOut, PYTHON_EXTRAS } from "./leave-out.mjs";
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
const list = path.join(cache, "python-packages.txt");
writeFileSync(list, run("uv", ["export", "--package", "kinemate-toolbox", "--frozen", "--no-dev", "--no-hashes", "--no-emit-workspace"]));
const python = pythonIn(path.join(cache, "bundle"));
const built = readdirSync(wheels).filter((f) => f.endsWith(".whl")).map((f) => path.join(wheels, f));
execFileSync("uv", ["pip", "install", "--python", python, "--break-system-packages", "--no-deps", "-r", list, ...built], { cwd: repo, stdio: "inherit" });
const site = run(python, ["-c", "import sysconfig; print(sysconfig.get_paths()['purelib'])"]).trim();

// The file shapes the worker and the tool box check against, inside the installed worker, where
// shapes.py looks first. Every AI starts the tool box with this Python, so it finds them too.
cpSync(path.join(repo, "packages", "schema", "json"), path.join(site, "kinemate_worker", "schemas"), { recursive: true });

console.log(`Left out ${leaveOut(target, PYTHON_EXTRAS)} files of Python that the app never uses.`);
sealPython();
checkWorks();
done();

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
 * worker and the tool box, and turns the test conveyor into a 3D model. A package our code uses
 * without listing it fails the build here with its name.
 */
function checkWorks() {
  execFileSync(python, ["-I", "-c", EVERY_MODULE], ALONE);
  run("uv", ["run", "kinemate-make-test-machine", "conveyor"]);
  rmSync(processConveyor(python), { recursive: true });
  console.log("The private Python works alone: every module imports and the test conveyor processes.");
}
