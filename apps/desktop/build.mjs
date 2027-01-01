// Builds the web side of the desktop app into .cache/bundle: the standalone helper (web) with only
// the files it needs, plus the page files and pictures Next.js leaves out of it, the file that starts
// it (helper.cjs), and the 3D packer (pack.mjs) and the app's own texts (words.cjs) as one file each, since
// the app has no repo to run its TypeScript from.
import { execFileSync } from "node:child_process";
import { cpSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { build } from "esbuild";
import { onlyUsedTexts } from "../../packages/words/scripts/only-used-texts.mjs";
import { flatten } from "./flatten.mjs";
import { leaveOut, WEB_EXTRAS } from "./leave-out.mjs";
import { building } from "./same-code.mjs";
import { carryVisualCpp } from "./visual-cpp.mjs";

const repo = path.join(import.meta.dirname, "..", "..");
const web = path.join(repo, "apps", "web");
const bundle = path.join(import.meta.dirname, ".cache", "bundle");

const built = building("web");
rmSync(path.join(web, ".next", "standalone"), { recursive: true, force: true });
execFileSync("pnpm", ["--filter", "web", "build"], {
  env: { ...process.env, KINEMATE_DESKTOP: "1" },
  stdio: "inherit",
  shell: process.platform === "win32",
});

const out = path.join(bundle, "web");
rmSync(out, { recursive: true, force: true });
cpSync(path.join(web, ".next", "standalone"), out, { recursive: true, verbatimSymlinks: true });
cpSync(path.join(web, ".next", "static"), path.join(out, "apps", "web", ".next", "static"), { recursive: true });
cpSync(path.join(web, "public"), path.join(out, "apps", "web", "public"), { recursive: true });
// The page that goes into every shared file, which the web app's own build made first.
cpSync(path.join(web, ".share-player"), path.join(out, "apps", "web", ".share-player"), { recursive: true });
flatten(out, path.join(repo, "node_modules", ".pnpm"));
console.log(`Left out ${leaveOut(out, WEB_EXTRAS)} files of the web app that only a build or an editor reads.`);
cpSync(path.join(import.meta.dirname, "helper.cjs"), path.join(bundle, "helper.cjs"));
if (process.platform === "win32") {
  const carried = carryVisualCpp(out, path.join(import.meta.dirname, ".cache", "windows-runtime"));
  console.log(`The app carries its own Visual C++ runtime: ${carried.join(", ")}.`);
}

const from = (file) => createRequire(file);
const functions = from(path.join(repo, "packages", "geometry", "package.json")).resolve("@gltf-transform/functions");
const pictures = path.join(path.dirname(from(functions).resolve("ndarray-pixels")), "ndarray-pixels-browser.js");
await build({
  entryPoints: [path.join(repo, "packages", "geometry", "src", "pack", "main.ts")],
  outfile: path.join(bundle, "pack.mjs"),
  bundle: true,
  platform: "node",
  format: "esm",
  // Some of its packages load Node's own modules with require, which a bundled ES module lacks.
  banner: { js: 'import { createRequire as bundleRequire } from "node:module"; const require = bundleRequire(import.meta.url);' },
  // The packer never opens a picture. The Node build of this picture package loads sharp, a native
  // package that the one file can't carry, so the packer takes the build that loads nothing.
  alias: { "ndarray-pixels": pictures },
  logLevel: "warning",
});

// Its own texts, those the app's files ask for. A test in packages/words checks that they all exist.
const ours = readdirSync(import.meta.dirname).filter((file) => file.endsWith(".cjs"));
await build({
  entryPoints: [path.join(repo, "packages", "words", "src", "index.ts")],
  outfile: path.join(bundle, "words.cjs"),
  bundle: true,
  platform: "node",
  format: "cjs",
  plugins: [onlyUsedTexts(ours.map((file) => readFileSync(path.join(import.meta.dirname, file), "utf8")).join("\n"))],
  logLevel: "warning",
});
built();
