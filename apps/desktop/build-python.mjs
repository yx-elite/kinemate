// Builds the desktop app's private Python into .cache/bundle: a copy of the standalone Python that
// uv installed for this repo, with only the worker and the tool box in it, at the versions in uv.lock.
import { execFileSync } from "node:child_process";
import { cpSync, readdirSync, rmSync, writeFileSync } from "node:fs";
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
const list = path.join(cache, "python-packages.txt");
const locked = run("uv", ["export", "--package", "kinemate-toolbox", "--frozen", "--no-dev", "--no-hashes", "--no-emit-workspace"]);
writeFileSync(list, locked);
const python = path.join(target, windows ? "python.exe" : "bin/python3");
const built = readdirSync(wheels).filter((f) => f.endsWith(".whl")).map((f) => path.join(wheels, f));
execFileSync("uv", ["pip", "install", "--python", python, "--break-system-packages", "--no-deps", "-r", list, ...built], { cwd: repo, stdio: "inherit" });

// The file shapes the worker and the tool box check against, inside the installed worker, where
// shapes.py looks first. Every AI starts the tool box with this Python, so it finds them too.
const site = run(python, ["-c", "import kinemate_worker, os; print(os.path.dirname(kinemate_worker.__file__))"]).trim();
cpSync(path.join(repo, "packages", "schema", "json"), path.join(site, "schemas"), { recursive: true });
