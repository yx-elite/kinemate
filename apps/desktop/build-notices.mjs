// Writes ThirdPartyNotices.txt into .cache: Kinemate's own licence and NOTICE, then the licence of every
// package the app carries. `dist` runs it, once both halves of the bundle are built, and puts the file
// beside the bundle in the app. It fails when a package has no licence that licences.mjs says yes to.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import path from "node:path";
import { handKept, joined, npmPackage, pythonPackages } from "./licences.mjs";
import { pythonIn } from "./python-check.mjs";

const repo = path.join(import.meta.dirname, "..", "..");
const cache = path.join(import.meta.dirname, ".cache");
const windows = process.platform === "win32";
const read = (file) => readFileSync(file, "utf8");

// The npm packages: all that our own packages depend on. Next.js and esbuild melt most of them into a few files,
// so no folder in the app says which ones it holds. Some never ship, and to name those does no harm.
const listed = JSON.parse(execFileSync("pnpm", ["licenses", "list", "--recursive", "--prod", "--json"], { cwd: repo, encoding: "utf8", maxBuffer: 2 ** 26, shell: windows }));
const npm = Object.entries(listed).flatMap(([licence, packages]) => packages.flatMap((one) => one.paths.map((folder) => npmPackage(folder, licence === "Unknown" ? undefined : licence))));
// Tools of the web app's build that leave something of theirs in it: a font, the denoiser's weights and base styles.
for (const name of ["@fontsource-variable/unbounded", "oidn-weights", "tailwindcss"]) npm.push(npmPackage(realpathSync(path.join(repo, "apps", "web", "node_modules", name))));
const screens = npm.flat();

// The private Python as it was built, with what it really holds.
const python = pythonIn(path.join(cache, "bundle"));
const [version, site, library] = execFileSync(python, ["-I", "-c", "import platform, sysconfig; p = sysconfig.get_paths(); print(platform.python_version(), p['purelib'], p['stdlib'], sep='\\n')"], { encoding: "utf8" }).trim().split(/\r?\n/);
const own = [path.join(library, "LICENSE.txt"), path.join(path.dirname(python), "LICENSE.txt")].find(existsSync);
const pythons = [{ name: "Python", version, licence: "PSF-2.0", texts: own ? [{ where: "LICENSE.txt", text: read(own) }] : [] }, ...pythonPackages(site)];

// libvips names its libraries in its own README, and their versions beside it. Their texts are among the hand-kept ones.
const isVips = (one) => /^@img\/sharp-(?:libvips|win32)-/.test(one.name);
const vips = Object.values(listed).flat().find(isVips).paths[0];
screens.find(isVips).texts.push({ where: "README.md", text: read(path.join(vips, "README.md")) });

const libraries = handKept().filter((one) => !one.only || one.only === process.platform);
checkLibraries();

// OpenSSL inside cryptography, for one, is in the package's own list with no licence, and among the hand-kept ones.
const kept = new Set(libraries.map((one) => `${one.name} ${one.version} ${one.in}`.toLowerCase()));
const packages = [...screens, ...pythons, ...libraries].filter((one) => one.licence || !kept.has(`${one.name} ${one.version} ${one.in?.split(" ")[0]}`.toLowerCase()));
const { count, text } = joined(packages);
const head = `Kinemate and the software in it

This file holds the licence of Kinemate, its NOTICE, and the licences of the software from others that
comes with it. Some of the packages named here only help one of the others and may not be in the app.
The licences of Electron and Chromium are in files of their own beside the app: LICENSE.electron.txt and
LICENSES.chromium.html.`;
const line = "=".repeat(80);
writeFileSync(path.join(cache, "ThirdPartyNotices.txt"), [head, read(path.join(repo, "LICENSE")).trim(), read(path.join(repo, "NOTICE")).trim(), text].join(`\n\n${line}\n\n`).replaceAll("\r", "") + "\n");
console.log(`ThirdPartyNotices.txt names ${count} packages and libraries: ${screens.length} from npm, ${pythons.length} from Python, ${libraries.length} by hand.`);

/**
 * The hand-kept list must fit what ships now: each library file in OpenCascade and VTK is on it, and so is each
 * library in libvips, at its version. A package it was written for at another version means: look at it again.
 */
function checkLibraries() {
  const problems = [];
  const folders = [path.join(site, "OCP", ".dylibs"), path.join(site, "cadquery_ocp.libs"), path.join(site, "vtkmodules", ".dylibs"), path.join(site, "vtk.libs")].filter(existsSync);
  for (const file of folders.flatMap((folder) => readdirSync(folder))) {
    const name = file.replace(/^lib(?=.)/, "").replace(/\.(?:dylib|dll)$/, "").replace(/-[0-9a-f]{32}$/, "");
    // VTK's own libraries, such as vtkCommonCore. Those it took from others are in small letters.
    if (/^vtk(?:[A-Z](?!ICOM)|x11)/.test(name) || !/\.(?:dylib|dll)$/.test(file)) continue;
    if (!libraries.some((one) => one.files && new RegExp(one.files, "i").test(name))) problems.push(`${file} is a library nobody wrote down.`);
  }
  for (const [key, now] of Object.entries(JSON.parse(read(path.join(vips, "versions.json"))))) {
    const one = libraries.find((other) => other.key === key);
    if (one?.version !== now) problems.push(`${key} ${now} in libvips is ${one ? `written down as ${one.version}` : "a library nobody wrote down"}.`);
  }
  const shipped = new Set([...screens, ...pythons].map((one) => `${one.name} ${one.version}`));
  for (const name of new Set(libraries.map((one) => one.in))) if (name.includes(" ") && !shipped.has(name)) problems.push(`The libraries in ${name} are written down, but the app carries another version.`);
  if (problems.length > 0) throw new Error(`apps/desktop/licences/libraries.json no longer fits:\n\n${problems.join("\n")}\n\nLook at what changed, and take each text from the library's own source.`);
}
