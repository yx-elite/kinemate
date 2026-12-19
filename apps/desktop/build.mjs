// Builds the web side of the desktop app into .cache/bundle: the standalone helper (web) with only
// the files it needs, plus the page files and pictures Next.js leaves out of it, and the 3D packer
// as one file (pack.mjs), since the app has no repo to run its TypeScript from.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, lstatSync, readdirSync, readFileSync, realpathSync, rmSync } from "node:fs";
import path from "node:path";
import { build } from "esbuild";

const repo = path.join(import.meta.dirname, "..", "..");
const web = path.join(repo, "apps", "web");
const bundle = path.join(import.meta.dirname, ".cache", "bundle");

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
flatten(out);

await build({
  entryPoints: [path.join(repo, "packages", "geometry", "src", "pack", "main.ts")],
  outfile: path.join(bundle, "pack.mjs"),
  bundle: true,
  platform: "node",
  format: "esm",
  // Some of its packages load Node's own modules with require, which a bundled ES module lacks.
  banner: { js: 'import { createRequire as bundleRequire } from "node:module"; const require = bundleRequire(import.meta.url);' },
  logLevel: "warning",
});

/**
 * Turns pnpm's layout, where packages find each other through links, into one plain node_modules
 * folder with a real copy of each package. Installers keep no links (the Windows one turns them
 * into copies in the wrong place, so Next.js can't find its own packages), and a plain folder
 * works the same everywhere.
 */
function flatten(folder) {
  const modules = path.join(folder, "node_modules");
  const store = path.join(modules, ".pnpm");
  for (const entry of readdirSync(store)) {
    if (entry === "node_modules") continue;
    for (const name of packagesIn(path.join(store, entry, "node_modules"))) {
      const from = path.join(store, entry, "node_modules", name);
      const to = path.join(modules, name);
      if (existsSync(to)) {
        if (version(to) !== version(from)) throw new Error(`Two versions of ${name} in the desktop app: ${version(to)} and ${version(from)}.`);
        continue;
      }
      cpSync(realpathSync(from), to, { recursive: true, dereference: true });
    }
  }
  // Next.js points at the packages that load native code under names of its own: real copies too.
  const named = path.join(folder, "apps", "web", ".next", "node_modules");
  for (const name of existsSync(named) ? packagesIn(named) : []) {
    const link = path.join(named, name);
    if (!lstatSync(link).isSymbolicLink()) continue;
    const target = realpathSync(link);
    rmSync(link);
    cpSync(target, link, { recursive: true, dereference: true });
  }
  rmSync(store, { recursive: true });
  // The web app's own node_modules holds only links to packages now in the folder above it.
  rmSync(path.join(folder, "apps", "web", "node_modules"), { recursive: true, force: true });
  const left = readdirSync(folder, { recursive: true }).filter((file) => lstatSync(path.join(folder, file)).isSymbolicLink());
  if (left.length > 0) throw new Error(`The desktop app still holds links, which installers drop: ${left.join(", ")}`);
}

/** The packages in a node_modules folder, with their scope: "next", "@swc/helpers". */
function packagesIn(modules) {
  if (!existsSync(modules)) return [];
  return readdirSync(modules)
    .filter((name) => !name.startsWith("."))
    .flatMap((name) => (name.startsWith("@") ? readdirSync(path.join(modules, name)).map((inner) => `${name}/${inner}`) : [name]));
}

function version(folder) {
  return JSON.parse(readFileSync(path.join(folder, "package.json"), "utf8")).version;
}
