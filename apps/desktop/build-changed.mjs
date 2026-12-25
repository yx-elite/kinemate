// Runs before `start`: builds the screens or the private Python again when the two are from different code.
import { execFileSync } from "node:child_process";
import path from "node:path";
import { halvesToBuild, noted, pythonCode } from "./same-code.mjs";

const HALVES = {
  web: { file: "build.mjs", words: "The app's screens are older than the code, so they are built again first." },
  python: { file: "build-python.mjs", words: "The app's Python is older than the code, so it is built again first." },
};

for (const half of halvesToBuild({ web: noted("web"), python: noted("python"), now: pythonCode() })) {
  console.log(HALVES[half].words);
  execFileSync(process.execPath, [path.join(import.meta.dirname, HALVES[half].file)], { stdio: "inherit" });
}
