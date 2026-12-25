import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

// The app has two halves: its screens (build.mjs) and its private Python (build-python.mjs). They talk
// in shapes that change together, so halves from two versions of the code can fail in the middle of
// Kinora's work. Each build notes which Python code it stood beside, and build-changed.mjs compares the
// two before `start`. The installed app needs no such look: GitHub builds both halves from the same code.

const REPO = path.join(import.meta.dirname, "..", "..");
const CACHE = path.join(import.meta.dirname, ".cache");
const PYTHON_CODE = ["apps/worker/src", "apps/worker/pyproject.toml", "apps/toolbox/src", "apps/toolbox/pyproject.toml", "packages/schema/json", "uv.lock", "apps/desktop/build-python.mjs"];

/** A fingerprint of the Python code under `root`. It reads what is in the files, not their dates, which a switch of branch and back changes. */
export function pythonCode(root = REPO) {
  const hash = createHash("sha256");
  const add = (name) => {
    const file = path.join(root, name);
    if (!statSync(file).isDirectory()) return void hash.update(`${name}\0`).update(readFileSync(file)).update("\0");
    for (const inside of readdirSync(file).sort()) if (inside !== "__pycache__" && !inside.startsWith(".")) add(`${name}/${inside}`);
  };
  PYTHON_CODE.forEach(add);
  return hash.digest("hex");
}

/** The halves to build again, so both are from the same code. `web` and `python` are what each noted, `now` the code as it is. */
export function halvesToBuild({ web, python, now }) {
  if (web && web === python) return [];
  return [web !== now && "web", python !== now && "python"].filter(Boolean);
}

const noteOf = (half) => path.join(CACHE, `${half}-made-from.txt`);

/** What a half noted at its last build, or undefined when it has no finished one. */
export function noted(half) {
  try {
    return readFileSync(noteOf(half), "utf8");
  } catch {
    return undefined;
  }
}

/** Call it as the build of a half starts, and what it gives once that is done: a build that fails leaves no note. */
export function building(half) {
  rmSync(noteOf(half), { force: true });
  const code = pythonCode();
  return () => {
    mkdirSync(CACHE, { recursive: true });
    writeFileSync(noteOf(half), code);
  };
}
